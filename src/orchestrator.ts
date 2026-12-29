// Phase 18 — Cross-App Task Orchestrator, Context Resolver, Checkpoint Journal & Fault Recovery.
// Never persists/restores approval tokens, never retries unsafe side effects, never claims external sends are undoable.

export type StepStatus = 'pending' | 'running' | 'waiting' | 'verified' | 'failed' | 'cancelled' | 'blocked' | 'unknown'

export interface PlanStep {
  id: string
  title: string
  dependsOn: string[]
  safeRead?: boolean
  optional?: boolean
  externalSideEffect?: boolean
  requiresFreshApproval?: boolean
  timeoutMs?: number
  undo?: () => { ok: boolean; conflict?: string }
  run: (ctx: Record<string, string>) => Promise<{ ok: boolean; evidence?: string; error?: string; externalRef?: string }>
  verify: (ctx: Record<string, string>) => boolean
}

export interface ExecutionPlan {
  id: string
  title: string
  owner: 'jarvis' | 'friday'
  steps: PlanStep[]
}

export interface TimelineEntry {
  at: number
  planId: string
  stepId: string
  status: StepStatus
  detail: string
}

export interface Checkpoint {
  planId: string
  completedExternal: string[]
  verifiedSteps: string[]
  refs: Record<string, string>
  expiresAt: number
  // SECURITY: approval tokens are intentionally absent!
}

export interface ContextEntity {
  kind: 'window' | 'selection' | 'account' | 'project' | 'answer' | 'file'
  id: string
  label: string
  version: number
}

export class ContextResolver {
  entities: ContextEntity[] = []

  set(entity: ContextEntity): void {
    this.entities = [...this.entities.filter(e => !(e.kind === entity.kind && e.id === entity.id)), entity]
  }

  resolve(pronoun: string): { status: 'resolved' | 'ambiguous' | 'missing'; entity?: ContextEntity; candidates?: ContextEntity[] } {
    const low = pronoun.toLowerCase().trim()
    const kindMap: Record<string, ContextEntity['kind']> = {
      'this': 'selection',
      'it': 'window',
      'same thing': 'selection',
      'previous answer': 'answer',
      'that file': 'file',
    }
    const kind = kindMap[low]
    const matches = kind ? this.entities.filter(e => e.kind === kind) : []
    if (!matches.length) return { status: 'missing' }
    if (matches.length > 1) return { status: 'ambiguous', candidates: matches }
    return { status: 'resolved', entity: matches[0] }
  }
}

export class TaskOrchestrator {
  timeline: TimelineEntry[] = []
  statuses: Record<string, StepStatus> = {}
  paused = false
  cancelled = false
  generation = 0
  completedExternal = new Set<string>()
  private undoStack: Array<{ stepId: string; external: boolean; fn?: () => { ok: boolean; conflict?: string } }> = []
  private seenEvents = new Set<string>()

  private log(planId: string, stepId: string, status: StepStatus, detail: string): void {
    // Redact any token-like substring defensively.
    const clean = detail.replace(/(?:sk-|gsk_|AIza|bearer\s+)\S+/gi, '[REDACTED]')
    this.timeline.push({ at: Date.now(), planId, stepId, status, detail: clean.slice(0, 220) })
    if (this.timeline.length > 120) this.timeline.shift()
  }

  stop(): void {
    this.cancelled = true
    this.generation += 1
  }

  pause(): void { this.paused = true }
  resume(): void { this.paused = false }

  checkpoint(planId: string, refs: Record<string, string>, ttlMs = 86400000, now = Date.now()): Checkpoint {
    const safeRefs: Record<string, string> = {}
    for (const [k, v] of Object.entries(refs)) {
      if (/token|approval|secret|password/i.test(k)) continue
      safeRefs[k] = v
    }
    return {
      planId,
      completedExternal: [...this.completedExternal],
      verifiedSteps: Object.entries(this.statuses).filter(([, s]) => s === 'verified').map(([id]) => id),
      refs: safeRefs,
      expiresAt: now + ttlMs,
    }
  }

  restoreCheckpoint(cp: Checkpoint, now = Date.now()): { ok: boolean; reason?: string } {
    if (now >= cp.expiresAt) return { ok: false, reason: 'Checkpoint expired — re-run after verification.' }
    this.completedExternal = new Set(cp.completedExternal)
    for (const id of cp.verifiedSteps) this.statuses[id] = 'verified'
    return { ok: true }
  }

  whatHappened(): string[] {
    return this.timeline.slice(-10).map(t => `${t.stepId}: ${t.status} (${t.detail})`)
  }

  whatNext(plan: ExecutionPlan): string {
    const next = plan.steps.find(s => !this.statuses[s.id] || this.statuses[s.id] === 'pending' || this.statuses[s.id] === 'waiting')
    return next ? next.title : 'All steps finished.'
  }

  clearHistory(): void {
    this.timeline = []
  }

  undoLastLocal(): { ok: boolean; reason?: string } {
    const top = this.undoStack.pop()
    if (!top) return { ok: false, reason: 'Nothing reversible to undo.' }
    if (top.external) return { ok: false, reason: 'External sends cannot be undone — follow manual recovery.' }
    if (!top.fn) return { ok: false, reason: 'No undo handler recorded.' }
    const res = top.fn()
    return res.ok ? { ok: true } : { ok: false, reason: res.conflict || 'Conflict prevented undo.' }
  }

  async execute(
    plan: ExecutionPlan,
    ctx: Record<string, string>,
    opts: {
      approvals?: Record<string, boolean>
      skipOptional?: string[]
      eventKey?: string
    } = {},
  ): Promise<{ status: 'completed' | 'failed' | 'cancelled' | 'paused' | 'blocked' | 'duplicate'; statuses: Record<string, StepStatus> }> {
    if (opts.eventKey) {
      if (this.seenEvents.has(opts.eventKey)) return { status: 'duplicate', statuses: { ...this.statuses } }
      this.seenEvents.add(opts.eventKey)
    }
    const gen = ++this.generation
    this.cancelled = false

    for (const step of plan.steps) {
      if (this.cancelled || gen !== this.generation) {
        this.statuses[step.id] = 'cancelled'
        this.log(plan.id, step.id, 'cancelled', 'Global stop or superseded callback.')
        return { status: 'cancelled', statuses: { ...this.statuses } }
      }
      if (this.paused) {
        this.statuses[step.id] = 'waiting'
        return { status: 'paused', statuses: { ...this.statuses } }
      }
      if (this.statuses[step.id] === 'verified' || (step.externalSideEffect && this.completedExternal.has(step.id))) {
        this.log(plan.id, step.id, 'verified', 'Skipped already-completed step (no duplicate effect).')
        continue
      }
      if (step.optional && opts.skipOptional?.includes(step.id)) {
        this.statuses[step.id] = 'cancelled'
        this.log(plan.id, step.id, 'cancelled', 'Optional step skipped.')
        continue
      }
      if (step.dependsOn.some(dep => this.statuses[dep] !== 'verified')) {
        this.statuses[step.id] = 'blocked'
        this.log(plan.id, step.id, 'blocked', 'Dependency not verified.')
        return { status: 'blocked', statuses: { ...this.statuses } }
      }
      if (step.requiresFreshApproval && !opts.approvals?.[step.id]) {
        this.statuses[step.id] = 'waiting'
        this.log(plan.id, step.id, 'waiting', 'Fresh approval required before continuing.')
        return { status: 'blocked', statuses: { ...this.statuses } }
      }

      this.statuses[step.id] = 'running'
      const maxAttempts = step.safeRead ? 2 : 1 // NEVER retry unsafe side effects!
      let lastErr = ''
      let done = false

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const timeoutMs = step.timeoutMs ?? 5000
          const outcome = await Promise.race([
            step.run(ctx),
            new Promise<{ ok: false; error: string }>(resolve => setTimeout(() => resolve({ ok: false, error: 'timeout' }), timeoutMs)),
          ])
          if (this.cancelled || gen !== this.generation) {
            this.statuses[step.id] = 'cancelled'
            return { status: 'cancelled', statuses: { ...this.statuses } }
          }
          if (outcome.ok) {
            if (!step.verify(ctx)) {
              this.statuses[step.id] = 'unknown'
              this.log(plan.id, step.id, 'unknown', 'Action returned ok, but independent state verification failed.')
              return { status: 'failed', statuses: { ...this.statuses } }
            }
            this.statuses[step.id] = 'verified'
            if (step.externalSideEffect) this.completedExternal.add(step.id)
            this.undoStack.push({ stepId: step.id, external: Boolean(step.externalSideEffect), fn: step.undo })
            this.log(plan.id, step.id, 'verified', outcome.evidence || 'Verified.')
            done = true
            break
          }
          lastErr = outcome.error || 'step-failed'
        } catch (err) {
          lastErr = err instanceof Error ? err.message : 'exception'
        }
      }

      if (!done) {
        this.statuses[step.id] = 'failed'
        this.log(plan.id, step.id, 'failed', lastErr)
        return { status: 'failed', statuses: { ...this.statuses } }
      }
    }
    return { status: 'completed', statuses: { ...this.statuses } }
  }
}
