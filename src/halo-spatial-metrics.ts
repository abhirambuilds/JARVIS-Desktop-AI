// Prompts 252–260 — Confidence-aware Halo spatial interaction math, pinch progress & ghost-hand calibration.
export interface Point2D { x: number; y: number }

/** Prompt 252 — Fades or freezes landmarks on low tracking confidence and releases held actions cleanly. */
export function landmarkVisualState(confidence: number, prevHeld: boolean): {
  mode: 'live' | 'fade' | 'lost'
  opacity: number
  releaseHeld: boolean
} {
  if (!Number.isFinite(confidence) || confidence < 0.35) {
    return { mode: 'lost', opacity: 0, releaseHeld: prevHeld }
  }
  if (confidence < 0.65) {
    return { mode: 'fade', opacity: Number(((confidence - 0.35) / 0.3).toFixed(2)), releaseHeld: false }
  }
  return { mode: 'live', opacity: 1, releaseHeld: false }
}

/** Prompt 254 — Normalized pinch progress ring with hysteresis (one commit per intentional pinch). */
export function evaluatePinchState(distanceNorm: number, wasPinched: boolean): {
  stage: 'hover' | 'armed' | 'commit' | 'held' | 'release'
  progress: number
  triggerAction: boolean
} {
  const clamped = Math.max(0, Math.min(1, 1 - (distanceNorm - 0.03) / 0.14))
  if (!wasPinched && distanceNorm <= 0.045) return { stage: 'commit', progress: 1, triggerAction: true }
  if (wasPinched && distanceNorm <= 0.07) return { stage: 'held', progress: 1, triggerAction: false }
  if (wasPinched && distanceNorm > 0.07) return { stage: 'release', progress: clamped, triggerAction: false }
  if (clamped >= 0.45) return { stage: 'armed', progress: clamped, triggerAction: false }
  return { stage: 'hover', progress: clamped, triggerAction: false }
}

/** Prompt 255 — Clamps palm-anchored radial menu inside viewport for left/right hands & long Indic labels. */
export function clampRadialCenter(palm: Point2D, radius: number, viewportW: number, viewportH: number, labelPad = 48): Point2D {
  const margin = radius + labelPad
  return {
    x: Math.max(margin, Math.min(viewportW - margin, palm.x)),
    y: Math.max(margin, Math.min(viewportH - margin, palm.y)),
  }
}

/** Prompt 253 — Velocity-scaled short trail (never interpreted as input). */
export function trailLengthForSpeed(pxPerSec: number, enabled: boolean): number {
  if (!enabled || !Number.isFinite(pxPerSec)) return 0
  return Math.max(0, Math.min(14, Math.round(pxPerSec / 140)))
}

/** Prompt 260 — Validates a 4-second reach sweep calibration trace (never marks failed sweep as learned). */
export function validateReachSweep(samples: Array<{ x: number; tMs: number }>): {
  ok: boolean
  spanX: number
  durationMs: number
  reason: string
} {
  if (samples.length < 10) return { ok: false, spanX: 0, durationMs: 0, reason: 'Too few tracking samples.' }
  const xs = samples.map(s => s.x)
  const ts = samples.map(s => s.tMs)
  const spanX = Math.max(...xs) - Math.min(...xs)
  const durationMs = Math.max(...ts) - Math.min(...ts)
  if (durationMs < 3200) return { ok: false, spanX, durationMs, reason: 'Sweep ended too early (need ~4 s).' }
  if (spanX < 0.45) return { ok: false, spanX, durationMs, reason: 'Horizontal reach sweep too narrow.' }
  return { ok: true, spanX: Number(spanX.toFixed(3)), durationMs, reason: 'Reach calibrated.' }
}
