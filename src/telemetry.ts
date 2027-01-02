// Phase 19.01 / 19.04 + Upgrade 003 — Bounded monotonic telemetry ring & anonymous turn tracer.
// Zero transcripts, prompts, window titles, audio bytes, or secrets are ever accepted or retained.

export interface TimingSample {
  reqId: string
  stage: string
  ms: number
  ok: boolean
}

export class TelemetryRing {
  samples: TimingSample[] = []
  capacity: number
  private seq = 0

  constructor(capacity = 200) {
    this.capacity = Math.max(16, capacity)
  }

  record(stage: string, ms: number, ok = true): TimingSample {
    if(!Number.isFinite(ms)||ms<0){ms=0;ok=false}
    const sample: TimingSample = {
      reqId: `r${++this.seq}`,
      stage,
      ms: Math.max(0, Number(ms.toFixed(3))),
      ok,
    }
    this.samples.push(sample)
    if (this.samples.length > this.capacity) {
      this.samples.splice(0, this.samples.length - this.capacity)
    }
    return sample
  }

  summary(stage?: string): { count: number; medianMs: number; p95Ms: number; failureCount: number } {
    const filtered = stage ? this.samples.filter(s => s.stage === stage) : this.samples
    if (!filtered.length) return { count: 0, medianMs: 0, p95Ms: 0, failureCount: 0 }
    const vals = filtered.map(s => s.ms).sort((a, b) => a - b)
    const mid=Math.floor(vals.length/2)
    const medianMs=vals.length%2?vals[mid]:(vals[mid-1]+vals[mid])/2
    const p95Ms = vals[Math.min(vals.length - 1, Math.ceil(vals.length * 0.95) - 1)]
    return {
      count: filtered.length,
      medianMs,
      p95Ms,
      failureCount: filtered.filter(s => !s.ok).length,
    }
  }

  clear(): void {
    this.samples = []
  }
}

export const TURN_STAGES = [
  'lastVoiced',
  'endpoint',
  'recognitionStart',
  'recognitionDone',
  'intent',
  'dispatch',
  'firstUsefulText',
  'firstSynthRequest',
  'decodedAudio',
  'scheduledOutput',
  'cancelledAt',
] as const

export type TurnStage = typeof TURN_STAGES[number]

const ALLOWED_DECODERS = new Set(['early', 'parakeet', 'tiny', 'consensus', 'small', 'none', 'server'])
const ALLOWED_AGENTS = new Set(['jarvis', 'friday'])
const ALLOWED_OUTCOMES = new Set(['ok', 'cancelled', 'error', 'ignored', 'pending'])

export interface TurnTrace {
  turnId: string
  agent: 'jarvis' | 'friday'
  decoder: string
  cached: boolean
  outcome: 'ok' | 'cancelled' | 'error' | 'ignored' | 'pending'
  skewed: boolean
  marks: Partial<Record<TurnStage, number>>
  spansMs: Partial<Record<string, number>>
  serverMs: Partial<Record<'vad' | 'decode' | 'synth', number>>
}

function roundMs(value: number): number {
  return Number(value.toFixed(3))
}

function calcSpan(a: number | undefined, b: number | undefined): { value?: number; skewed: boolean } {
  if (a === undefined || b === undefined) return { skewed: false }
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return { skewed: true }
  return { value: roundMs(b - a), skewed: false }
}

export class TurnTracer {
  private seq = 0
  private active = new Map<string, TurnTrace>()
  readonly completed: TurnTrace[] = []
  readonly capacity: number

  constructor(capacity = 120) {
    this.capacity = Math.max(16, capacity)
  }

  begin(agent: string, lastVoiced?: number, endpoint?: number): string {
    const turnId = `t${++this.seq}`
    const trace: TurnTrace = {
      turnId,
      agent: ALLOWED_AGENTS.has(agent) ? (agent as 'jarvis' | 'friday') : 'jarvis',
      decoder: 'none',
      cached: false,
      outcome: 'pending',
      skewed: false,
      marks: {},
      spansMs: {},
      serverMs: {},
    }
    this.active.set(turnId, trace)
    // Bound concurrent active slots so abandoned turns never leak memory.
    if (this.active.size > 32) {
      const oldest = this.active.keys().next().value
      if (oldest) this.finish(oldest, 'cancelled')
    }
    if (lastVoiced !== undefined) this.mark(turnId, 'lastVoiced', lastVoiced)
    if (endpoint !== undefined) this.mark(turnId, 'endpoint', endpoint)
    return turnId
  }

  mark(turnId: string | null | undefined, stage: TurnStage, at: number): void {
    if (!turnId || !TURN_STAGES.includes(stage)) return
    const trace = this.active.get(turnId)
    if (!trace) return
    if (!Number.isFinite(at) || at < 0) {
      trace.skewed = true
      return
    }
    // Preserve first meaningful occurrence for first-token/audio milestones; reject backward skew.
    if (trace.marks[stage] !== undefined && (stage === 'firstUsefulText' || stage === 'firstSynthRequest' || stage === 'decodedAudio' || stage === 'scheduledOutput')) {
      return
    }
    trace.marks[stage] = roundMs(at)
  }

  setMeta(turnId: string | null | undefined, meta: { decoder?: string; cached?: boolean; vadMs?: number; decodeMs?: number; synthMs?: number }): void {
    if (!turnId) return
    const trace = this.active.get(turnId)
    if (!trace) return
    if (meta.decoder && ALLOWED_DECODERS.has(meta.decoder)) trace.decoder = meta.decoder
    if (typeof meta.cached === 'boolean') trace.cached = meta.cached
    for (const [k, v] of [['vad', meta.vadMs], ['decode', meta.decodeMs], ['synth', meta.synthMs]] as const) {
      if (v === undefined) continue
      if (!Number.isFinite(v) || v < 0) {
        trace.skewed = true
      } else {
        trace.serverMs[k] = roundMs(v)
      }
    }
  }

  finish(turnId: string | null | undefined, outcome: 'ok' | 'cancelled' | 'error' | 'ignored', at?: number): TurnTrace | null {
    if (!turnId) return null
    const trace = this.active.get(turnId)
    if (!trace) return null
    this.active.delete(turnId)
    trace.outcome = ALLOWED_OUTCOMES.has(outcome) ? outcome : 'error'
    if (outcome === 'cancelled' && at !== undefined) this.recordCancel(trace, at)
    this.computeSpans(trace)
    this.completed.push(trace)
    if (this.completed.length > this.capacity) {
      this.completed.splice(0, this.completed.length - this.capacity)
    }
    return trace
  }

  private recordCancel(trace: TurnTrace, at: number): void {
    if (!Number.isFinite(at) || at < 0) {
      trace.skewed = true
      return
    }
    trace.marks.cancelledAt = roundMs(at)
  }

  private computeSpans(trace: TurnTrace): void {
    const m = trace.marks
    const origin = m.lastVoiced ?? m.endpoint
    const pairs: [string, number | undefined, number | undefined][] = [
      ['tail', m.lastVoiced, m.endpoint],
      ['recognition', m.recognitionStart, m.recognitionDone],
      ['voicedToRecognition', origin, m.recognitionDone],
      ['voicedToIntent', origin, m.intent],
      ['voicedToDispatch', origin, m.dispatch],
      ['voicedToText', origin, m.firstUsefulText],
      ['voicedToSynthReq', origin, m.firstSynthRequest],
      ['voicedToDecoded', origin, m.decodedAudio],
      ['voicedToScheduled', origin, m.scheduledOutput],
      ['endpointToScheduled', m.endpoint, m.scheduledOutput],
      ['cancelLatency', origin, m.cancelledAt],
    ]
    for (const [name, a, b] of pairs) {
      const { value, skewed } = calcSpan(a, b)
      if (skewed) trace.skewed = true
      if (value !== undefined) trace.spansMs[name] = value
    }
  }

  latest(): TurnTrace | null {
    return this.completed.at(-1) ?? null
  }

  summary(span: string, agent?: 'jarvis' | 'friday'): { count: number; medianMs: number; p95Ms: number; cancelledCount: number; errorCount: number; skewedCount: number } {
    const pool = agent ? this.completed.filter(t => t.agent === agent) : this.completed
    const vals = pool
      .filter(t => t.outcome === 'ok' && typeof t.spansMs[span] === 'number')
      .map(t => t.spansMs[span]!)
      .sort((a, b) => a - b)
    const cancelledCount = pool.filter(t => t.outcome === 'cancelled').length
    const errorCount = pool.filter(t => t.outcome === 'error').length
    const skewedCount = pool.filter(t => t.skewed).length
    if (!vals.length) return { count: 0, medianMs: 0, p95Ms: 0, cancelledCount, errorCount, skewedCount }
    const mid = Math.floor(vals.length / 2)
    const medianMs = vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2
    const p95Ms = vals[Math.min(vals.length - 1, Math.ceil(vals.length * 0.95) - 1)]
    return { count: vals.length, medianMs, p95Ms, cancelledCount, errorCount, skewedCount }
  }

  clear(): void {
    this.active.clear()
    this.completed.length = 0
  }
}
