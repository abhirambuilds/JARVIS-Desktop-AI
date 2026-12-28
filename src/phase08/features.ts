export type Landmark = { x: number; y: number; z: number }

export type GestureLabel = 'tools' | 'pause' | 'no-action'
export type GestureAction = 'tools' | 'pause'

export const GESTURE_LABELS: readonly GestureLabel[] = ['tools', 'pause', 'no-action']
export const FEATURE_DIM = 30
export const FEATURE_SCHEMA_VERSION = 1

export type FeatureSample = {
  id: string
  sessionId: string
  label: GestureLabel
  features: number[]
  timestampMs: number
}

export type RecordingSession = {
  id: string
  name: string
  condition: string
  createdAtMs: number
  durationMs: number
  samples: FeatureSample[]
}

const MIN_PALM_SPAN = 0.03
const EPS = 1e-6

function round4(value: number): number {
  return Math.round(value * 10000) / 10000
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

export function dist3(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

export function dist2(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function curlCosine(mcp: Landmark, pip: Landmark, tip: Landmark): number {
  const ux = mcp.x - pip.x
  const uy = mcp.y - pip.y
  const uz = mcp.z - pip.z
  const vx = tip.x - pip.x
  const vy = tip.y - pip.y
  const vz = tip.z - pip.z
  const nu = Math.hypot(ux, uy, uz)
  const nv = Math.hypot(vx, vy, vz)
  if (nu < EPS || nv < EPS) return 0
  return clamp((ux * vx + uy * vy + uz * vz) / (nu * nv), -1, 1)
}

/** Reject incomplete, non-finite, or wildly out-of-range landmark arrays. */
export function isValidHand(hand: unknown): hand is Landmark[] {
  if (!Array.isArray(hand) || hand.length !== 21) return false
  for (let i = 0; i < 21; i++) {
    const p = hand[i] as Partial<Landmark> | null | undefined
    if (!p || typeof p !== 'object') return false
    if (
      typeof p.x !== 'number' || !Number.isFinite(p.x) || p.x < -0.5 || p.x > 1.5 ||
      typeof p.y !== 'number' || !Number.isFinite(p.y) || p.y < -0.5 || p.y > 1.5 ||
      typeof p.z !== 'number' || !Number.isFinite(p.z) || p.z < -2.0 || p.z > 2.0
    ) {
      return false
    }
  }
  return true
}

/** Select the most prominent valid hand so distant background hands cannot hijack tracking. */
export function pickPrimaryHand(hands: readonly unknown[]): Landmark[] | null {
  if (!Array.isArray(hands) || hands.length === 0) return null
  let best: Landmark[] | null = null
  let bestSpan = 0
  for (const candidate of hands) {
    if (!isValidHand(candidate)) continue
    const span = Math.max(dist2(candidate[0], candidate[9]), dist2(candidate[5], candidate[17]))
    if (span >= MIN_PALM_SPAN && span > bestSpan) {
      bestSpan = span
      best = candidate
    }
  }
  return best
}

/**
 * Extract 30 translation- and scale-invariant biomechanical features from one 21-point hand.
 * Raw image pixels and absolute screen coordinates are discarded immediately.
 *
 * Layout (length 30):
 *   0..4   : normalized tip-to-wrist distances   (thumb, index, middle, ring, pinky)
 *   5..9   : normalized tip-to-MCP/CMC distances (thumb->2, index->5, middle->9, ring->13, pinky->17)
 *  10..14  : extension ratios tip/pip            (4/3, 8/6, 12/10, 16/14, 20/18)
 *  15..19  : normalized fingertip spreads        (4-8, 8-12, 12-16, 16-20, 4-17)
 *  20..23  : finger PIP joint curl cosines       (index, middle, ring, pinky)
 *  24      : normalized thumb abduction          (4-5)
 *  25..29  : relative z-depths of fingertips     (z_tip - z_wrist) / palm, clamped [-2, 2]
 */
export function extractFeatures(hand: Landmark[]): number[] | null {
  if (!isValidHand(hand)) return null
  const wrist = hand[0]
  const palm = Math.max(dist2(wrist, hand[9]), dist2(hand[5], hand[17]))
  if (!Number.isFinite(palm) || palm < MIN_PALM_SPAN) return null

  const features: number[] = new Array(FEATURE_DIM)
  const tips = [4, 8, 12, 16, 20]
  const pips = [3, 6, 10, 14, 18]
  const mcps = [2, 5, 9, 13, 17]

  for (let i = 0; i < 5; i++) {
    features[i] = round4(clamp(dist2(hand[tips[i]], wrist) / palm, 0, 4))
    features[5 + i] = round4(clamp(dist2(hand[tips[i]], hand[mcps[i]]) / palm, 0, 3))
    const pipDist = Math.max(dist2(hand[pips[i]], wrist), palm * 0.05)
    features[10 + i] = round4(clamp(dist2(hand[tips[i]], wrist) / pipDist, 0, 3))
  }

  features[15] = round4(clamp(dist2(hand[4], hand[8]) / palm, 0, 3))
  features[16] = round4(clamp(dist2(hand[8], hand[12]) / palm, 0, 3))
  features[17] = round4(clamp(dist2(hand[12], hand[16]) / palm, 0, 3))
  features[18] = round4(clamp(dist2(hand[16], hand[20]) / palm, 0, 3))
  features[19] = round4(clamp(dist2(hand[4], hand[17]) / palm, 0, 3))

  features[20] = round4(curlCosine(hand[5], hand[6], hand[8]))
  features[21] = round4(curlCosine(hand[9], hand[10], hand[12]))
  features[22] = round4(curlCosine(hand[13], hand[14], hand[16]))
  features[23] = round4(curlCosine(hand[17], hand[18], hand[20]))

  features[24] = round4(clamp(dist2(hand[4], hand[5]) / palm, 0, 2.5))

  for (let i = 0; i < 5; i++) {
    features[25 + i] = round4(clamp((hand[tips[i]].z - wrist.z) / palm, -2, 2))
  }

  for (let i = 0; i < FEATURE_DIM; i++) {
    if (!Number.isFinite(features[i])) return null
  }
  return features
}

export function isValidFeatureVector(features: unknown): features is number[] {
  if (!Array.isArray(features) || features.length !== FEATURE_DIM) return false
  for (let i = 0; i < FEATURE_DIM; i++) {
    if (typeof features[i] !== 'number' || !Number.isFinite(features[i])) return false
  }
  return true
}

export function countByLabel(samples: readonly FeatureSample[]): Record<GestureLabel, number> {
  const counts: Record<GestureLabel, number> = { tools: 0, pause: 0, 'no-action': 0 }
  for (const sample of samples) {
    if (sample.label === 'tools' || sample.label === 'pause' || sample.label === 'no-action') {
      counts[sample.label]++
    }
  }
  return counts
}
