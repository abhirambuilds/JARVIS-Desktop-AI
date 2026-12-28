// Phase 06 centralized, immutable, single-use spoken approval engine.
// In-memory only: never logs or persists sensitive approval payloads.

export type RiskLevel = 'low' | 'review' | 'sensitive'
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'invalidated' | 'consumed'
export type ApprovalActionType =
  | 'ai_prompt'
  | 'email_draft'
  | 'whatsapp_draft'
  | 'batch_close'
  | 'quit_assistant'
  | 'private_action'
  | 'desktop_action'
export type DecisionSource =
  | 'user_voice'
  | 'user_text'
  | 'model_output'
  | 'document'
  | 'webpage'
  | 'assistant_speech'
  | 'background_media'

export interface PendingApproval {
  readonly id: string
  readonly actionType: ApprovalActionType
  readonly target: string
  readonly risk: RiskLevel
  readonly parameters: Readonly<Record<string, string>>
  readonly payloadDigest: string
  readonly summary: string
  readonly createdAt: number
  readonly expiresAt: number
  readonly status: ApprovalStatus
  readonly source: DecisionSource
}

export interface ApprovalRequestInput {
  actionType: ApprovalActionType
  target: string
  parameters: Record<string, string>
  summary: string
  risk?: RiskLevel
  source?: DecisionSource
}

export type ApprovalOutcome =
  | 'approved'
  | 'rejected'
  | 'ambiguous'
  | 'no_pending'
  | 'expired'
  | 'replayed'
  | 'untrusted_source'
  | 'corrected'
  | 'invalidated'

export interface ApprovalDecision {
  outcome: ApprovalOutcome
  message: string
  approval?: PendingApproval
  authorizedAction?: PendingApproval
}

// Interface contract for future Gmail / WhatsApp / file / AI / automation adapters.
export interface ApprovalIntegrationAdapter {
  readonly actionType: ApprovalActionType
  describe(parameters: Readonly<Record<string, string>>): string
  executeAuthorized(approval: PendingApproval): Promise<string>
}

const TRUSTED_SOURCES = new Set<DecisionSource>(['user_voice', 'user_text'])
export const DEFAULT_APPROVAL_TTL_MS = 60_000

const AFFIRMATIVE =
  /^(?:(?:uh|um|okay|ok|well) )?(?:yes(?:,? (?:please(?: confirm)?|confirmed?|confirm(?: it)?|go ahead|do it|proceed))?|yeah(?:,? confirm(?: it)?)?|yep(?:,? confirm(?: it)?)?|sure(?:,? confirm(?: it)?)?|ok(?:ay)? confirm(?: it)?|confirm(?: yes| it|ed)?|go ahead|proceed|do it|approved?)$/i
const REJECTION =
  /^(?:no(?:,? (?:thanks|thank you))?|cancel(?: it)?|stop|don'?t do it|do not do it|never ?mind|abort|forget it|discard)$/i
const CORRECTION =
  /^(?:(?:sorry|no|actually)[, ]+)?(?:change|update|replace) (?:the )?(recipient|subject|message|body|prompt|target) (?:to|with) (.+)$/i
const REPLACE_ALT = /^no[, ]+i meant (.+)$/i

function canonicalDigest(actionType: string, target: string, parameters: Record<string, string>): string {
  const keys = Object.keys(parameters).sort()
  const ordered: Record<string, string> = {}
  for (const key of keys) ordered[key] = parameters[key]
  // Deterministic FNV-1a 64-bit hex digest (pure sync JS, zero external deps).
  const serialized = JSON.stringify({ actionType, target, parameters: ordered })
  let h1 = 0x811c9dc5
  let h2 = 0x811c9dc5
  for (let i = 0; i < serialized.length; i++) {
    const c = serialized.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (c + i), 0x01000193) >>> 0
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `appr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function classifyApprovalUtterance(text: string): {
  kind: 'approve' | 'reject' | 'correct' | 'ambiguous'
  field?: string
  value?: string
} {
  const raw = text.replace(/\s+/g, ' ').trim()
  if (!raw) return { kind: 'ambiguous' }
  const corr = CORRECTION.exec(raw)
  if (corr) {
    const field = corr[1].toLowerCase() === 'body' ? 'message' : corr[1].toLowerCase()
    return { kind: 'correct', field, value: corr[2].trim() }
  }
  const alt = REPLACE_ALT.exec(raw)
  if (alt) return { kind: 'correct', field: 'content', value: alt[1].trim() }
  const clean = raw.replace(/[.!?]+$/, '')
  if (AFFIRMATIVE.test(clean)) return { kind: 'approve' }
  if (REJECTION.test(clean)) return { kind: 'reject' }
  return { kind: 'ambiguous' }
}

export class ApprovalEngine {
  private pending: PendingApproval | null = null
  private consumedIds = new Set<string>()
  private seenTranscripts = new Map<string, number>()
  private readonly ttlMs: number
  private readonly now: () => number

  constructor(ttlMs = DEFAULT_APPROVAL_TTL_MS, now: () => number = () => Date.now()) {
    this.ttlMs = ttlMs
    this.now = now
  }

  private build(input: ApprovalRequestInput): PendingApproval {
    const createdAt = this.now()
    const cleanParams: Record<string, string> = {}
    for (const [k, v] of Object.entries(input.parameters)) {
      cleanParams[k] = String(v)
    }
    const frozenParams = Object.freeze(cleanParams)
    const target = input.target.trim()
    const source = input.source ?? 'user_voice'
    return Object.freeze({
      id: makeId(),
      actionType: input.actionType,
      target,
      risk: input.risk ?? (input.actionType === 'batch_close' || input.actionType === 'quit_assistant' ? 'sensitive' : 'review'),
      parameters: frozenParams,
      payloadDigest: canonicalDigest(input.actionType, target, cleanParams),
      summary: input.summary.trim().slice(0, 400),
      createdAt,
      expiresAt: createdAt + this.ttlMs,
      status: 'pending' as const,
      source,
    })
  }

  current(): PendingApproval | null {
    if (!this.pending) return null
    if (this.now() >= this.pending.expiresAt) {
      this.pending = null
      return null
    }
    return this.pending
  }

  request(input: ApprovalRequestInput): PendingApproval {
    const source = input.source ?? 'user_voice'
    if (!TRUSTED_SOURCES.has(source)) {
      throw new Error('Untrusted sources cannot create approval requests.')
    }
    // Nested requests cleanly replace and invalidate any prior pending approval.
    const approval = this.build({ ...input, source })
    this.pending = approval
    return approval
  }

  clear() {
    this.pending = null
  }

  respond(
    text: string,
    options: {
      source?: DecisionSource
      transcriptId?: string
      heardAt?: number
      expectedId?: string
    } = {},
  ): ApprovalDecision {
    const source = options.source ?? 'user_voice'
    if (!TRUSTED_SOURCES.has(source)) {
      return {
        outcome: 'untrusted_source',
        message: 'Untrusted input cannot approve or modify actions.',
        approval: this.current() ?? undefined,
      }
    }
    const pending = this.pending
    if (!pending) {
      return { outcome: 'no_pending', message: 'Nothing is waiting for confirmation.' }
    }
    if (this.now() >= pending.expiresAt) {
      const expired = Object.freeze({ ...pending, status: 'expired' as const })
      this.pending = null
      return { outcome: 'expired', message: 'That request expired. Please ask again.', approval: expired }
    }
    if (options.expectedId && options.expectedId !== pending.id) {
      return {
        outcome: 'invalidated',
        message: 'That request changed. Please review the current request.',
        approval: pending,
      }
    }
    if (options.heardAt !== undefined && options.heardAt < pending.createdAt) {
      return {
        outcome: 'replayed',
        message: 'Ignored an older transcript from before this request.',
        approval: pending,
      }
    }
    if (options.transcriptId) {
      const now = this.now()
      for (const [id, expiresAt] of this.seenTranscripts) {
        if (expiresAt > now) break
        this.seenTranscripts.delete(id)
      }
      if (this.seenTranscripts.has(options.transcriptId)) {
        return {
          outcome: 'replayed',
          message: 'Ignored duplicate recognition result.',
          approval: pending,
        }
      }
      if (this.seenTranscripts.size >= 4096) {
        return {
          outcome: 'ambiguous',
          message: 'Too many recognition results. Wait briefly or use the confirmation button.',
          approval: pending,
        }
      }
      this.seenTranscripts.set(options.transcriptId, now + this.ttlMs)
    }
    const recomputed = canonicalDigest(pending.actionType, pending.target, { ...pending.parameters })
    if (recomputed !== pending.payloadDigest || this.consumedIds.has(pending.id)) {
      const invalid = Object.freeze({ ...pending, status: 'invalidated' as const })
      this.pending = null
      return {
        outcome: 'invalidated',
        message: 'Request changed or was already processed. Please start again.',
        approval: invalid,
      }
    }

    const decision = classifyApprovalUtterance(text)
    if (decision.kind === 'reject') {
      const rejected = Object.freeze({ ...pending, status: 'rejected' as const })
      this.pending = null
      return { outcome: 'rejected', message: 'Cancelled.', approval: rejected }
    }
    if (decision.kind === 'correct' && decision.field && decision.value) {
      const updated = { ...pending.parameters }
      if (decision.field === 'content') {
        const key = 'prompt' in updated ? 'prompt' : 'message' in updated ? 'message' : 'content'
        updated[key] = decision.value
      } else {
        updated[decision.field] = decision.value
      }
      const details = Object.entries(updated)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}: ${v}`)
      const replacement = this.build({
        actionType: pending.actionType,
        target: pending.target,
        parameters: updated,
        summary: [pending.target, ...details].join(' · '),
        risk: pending.risk,
        source,
      })
      this.pending = replacement
      return {
        outcome: 'corrected',
        message: `Updated. ${replacement.summary}. Say yes, confirm or cancel.`,
        approval: replacement,
      }
    }
    if (decision.kind === 'approve') {
      const consumed = Object.freeze({ ...pending, status: 'consumed' as const })
      this.consumedIds.add(pending.id)
      this.pending = null
      return {
        outcome: 'approved',
        message: `Confirmed ${pending.target}.`,
        approval: consumed,
        authorizedAction: consumed,
      }
    }
    return {
      outcome: 'ambiguous',
      message: 'Please say yes confirm to proceed, or cancel to discard.',
      approval: pending,
    }
  }
}
