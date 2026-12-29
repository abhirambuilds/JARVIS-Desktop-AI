// Phase 19.01 / 19.04 — Bounded monotonic telemetry ring (anonymous request IDs, zero private text).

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
