// Prompt 232 — Shared motion language tokens, presets & leak-free animation loop registry.
export type MotionPreset = 'full' | 'balanced' | 'reduced'
export type MotionState = 'idle' | 'hovered' | 'listening' | 'active' | 'success' | 'blocked' | 'canceled' | 'error'

export interface MotionTokens {
  preset: MotionPreset
  fastMs: number
  mediumMs: number
  slowMs: number
  easeSpatial: string
  springDamping: number
  glowStrength: number
  particlesEnabled: boolean
  blurEnabled: boolean
  bloomEnabled: boolean
  shadowsEnabled: boolean
}

export const MOTION_PRESETS: Record<MotionPreset, MotionTokens> = {
  full: {
    preset: 'full',
    fastMs: 140,
    mediumMs: 280,
    slowMs: 560,
    easeSpatial: 'cubic-bezier(0.22, 1, 0.36, 1)',
    springDamping: 0.78,
    glowStrength: 1,
    particlesEnabled: true,
    blurEnabled: true,
    bloomEnabled: true,
    shadowsEnabled: true,
  },
  balanced: {
    preset: 'balanced',
    fastMs: 110,
    mediumMs: 200,
    slowMs: 360,
    easeSpatial: 'cubic-bezier(0.25, 0.85, 0.35, 1)',
    springDamping: 0.86,
    glowStrength: 0.55,
    particlesEnabled: true,
    blurEnabled: false,
    bloomEnabled: false,
    shadowsEnabled: true,
  },
  reduced: {
    preset: 'reduced',
    fastMs: 0,
    mediumMs: 0,
    slowMs: 0,
    easeSpatial: 'linear',
    springDamping: 1,
    glowStrength: 0,
    particlesEnabled: false,
    blurEnabled: false,
    bloomEnabled: false,
    shadowsEnabled: false,
  },
}

/** Tracks active animation disposers so zero infinite loops survive unmount/hidden state. */
export class AnimationRegistry {
  private handles = new Map<string, () => void>()

  register(id: string, stop: () => void): void {
    this.stop(id)
    this.handles.set(id, stop)
  }

  stop(id: string): void {
    const fn = this.handles.get(id)
    if (fn) {
      this.handles.delete(id)
      fn()
    }
  }

  stopAll(): void {
    for (const fn of this.handles.values()) fn()
    this.handles.clear()
  }

  activeCount(): number {
    return this.handles.size
  }
}

export function resolveMotionPreset(userPreset: MotionPreset, osReducedMotion: boolean): MotionPreset {
  if (osReducedMotion) return 'reduced'
  return userPreset
}
