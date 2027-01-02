// Prompt 269 — Frame-budget governor degrading particles -> blur -> bloom -> shadows -> updateHz.
import { MOTION_PRESETS, type MotionPreset, type MotionTokens } from './system.ts'

export interface GovernorInput {
  preset: MotionPreset
  osReducedMotion: boolean
  p95FrameMs: number
  hidden: boolean
  onBattery: boolean
}

export interface GovernorState {
  tokens: MotionTokens
  updateHz: number
  paused: boolean
  degradeLevel: 0 | 1 | 2 | 3 | 4 | 5
  reason: string
}

export function evaluateFrameBudget(input: GovernorInput): GovernorState {
  if (input.hidden) {
    return { tokens: MOTION_PRESETS.reduced, updateHz: 0, paused: true, degradeLevel: 5, reason: 'hidden-paused' }
  }
  if (input.osReducedMotion || input.preset === 'reduced') {
    return { tokens: MOTION_PRESETS.reduced, updateHz: 30, paused: false, degradeLevel: 5, reason: 'reduced-motion' }
  }
  const base = { ...MOTION_PRESETS[input.preset] }
  let level: 0 | 1 | 2 | 3 | 4 | 5 = 0
  let hz = input.onBattery ? 30 : 60
  if (input.p95FrameMs > 18 || input.onBattery) { base.particlesEnabled = false; level = 1 }
  if (input.p95FrameMs > 24) { base.blurEnabled = false; level = 2 }
  if (input.p95FrameMs > 28) { base.bloomEnabled = false; level = 3 }
  if (input.p95FrameMs > 34) { base.shadowsEnabled = false; hz = 30; level = 4 }
  if (input.p95FrameMs > 48) { hz = 20; level = 5 }
  return {
    tokens: base,
    updateHz: hz,
    paused: false,
    degradeLevel: level,
    reason: level === 0 ? 'full-budget' : `degraded-l${level}`,
  }
}
