import {
  extractFeatures,
  FEATURE_DIM,
  FEATURE_SCHEMA_VERSION,
  GESTURE_LABELS,
  isValidFeatureVector,
  type FeatureSample,
  type GestureAction,
  type GestureLabel,
  type Landmark,
  type RecordingSession,
} from './features.ts'

export type Prediction = {
  label: GestureLabel
  confidence: number
  rejected: boolean
  scores: Record<GestureLabel, number>
}

export type TrainedModel = {
  version: number
  labels: GestureLabel[]
  featureDim: number
  mean: number[]
  std: number[]
  weights: number[][]
  bias: number[]
  trainedSessionIds: string[]
  trainedSampleCount: number
  trainedAtMs: number
}

export type ClassMetrics = {
  support: number
  correct: number
  accuracy: number
  predictedAs: Record<GestureLabel, number>
}

export type ModelMetrics = {
  model: 'rules' | 'learned'
  totalSamples: number
  overallAccuracy: number
  perClass: Record<GestureLabel, ClassMetrics>
  rawFalsePositives: number
  falseTriggers: number
  noActionSamples: number
  noActionDurationMin: number
  falseTriggersPerMinute: number
  avgLatencyMs: number
  p95LatencyMs: number
}

export type EvaluationSummary = {
  holdoutSessionId: string
  holdoutSessionName: string
  trainedSessionIds: string[]
  trainedSampleCount: number
  rules: ModelMetrics
  learned: ModelMetrics
  useLearned: boolean
  decisionReason: string
  evaluatedAtMs: number
}

export type TrainAndEvaluateResult =
  | { ok: true; model: TrainedModel; evaluation: EvaluationSummary }
  | { ok: false; reason: string }

export const DEFAULT_MIN_CONFIDENCE = 0.68
export const DEFAULT_MIN_MARGIN = 0.20

function zeroScores(): Record<GestureLabel, number> {
  return { tools: 0, pause: 0, 'no-action': 0 }
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now()
}

function softmax(logits: number[]): number[] {
  let maxLogit = logits[0]
  for (let i = 1; i < logits.length; i++) {
    if (logits[i] > maxLogit) maxLogit = logits[i]
  }
  const exps = new Array<number>(logits.length)
  let sum = 0
  for (let i = 0; i < logits.length; i++) {
    const val = Math.exp(Math.max(-60, Math.min(60, logits[i] - maxLogit)))
    exps[i] = val
    sum += val
  }
  return exps.map(v => v / (sum || 1))
}

/**
 * Deterministic rules baseline evaluated directly on the 30-dim geometry feature vector
 * so live inference and stored consented held-out evaluation match 1-for-1.
 *
 *   pause : open palm (4 fingers extended, thumb abducted, fingers separated)
 *   tools : V/peace sign (index + middle extended & separated, ring + pinky curled)
 *   else  : no-action
 */
export function classifyRulesFromFeatures(features: number[]): Prediction {
  if (!isValidFeatureVector(features)) {
    return { label: 'no-action', confidence: 0, rejected: true, scores: zeroScores() }
  }
  const extIndex = features[11]
  const extMiddle = features[12]
  const extRing = features[13]
  const extPinky = features[14]
  const spreadIM = features[16]
  const spreadMR = features[17]
  const thumbAbd = features[24]
  const pinchTI = features[15]

  const isOpenPalm =
    extIndex > 1.18 &&
    extMiddle > 1.18 &&
    extRing > 1.16 &&
    extPinky > 1.14 &&
    thumbAbd > 0.42 &&
    spreadIM > 0.16 &&
    spreadMR > 0.14

  const isToolsV =
    extIndex > 1.18 &&
    extMiddle > 1.18 &&
    extRing < 1.08 &&
    extPinky < 1.08 &&
    spreadIM > 0.24 &&
    pinchTI > 0.30

  if (isOpenPalm) {
    return {
      label: 'pause',
      confidence: 0.90,
      rejected: false,
      scores: { tools: 0.03, pause: 0.90, 'no-action': 0.07 },
    }
  }
  if (isToolsV) {
    return {
      label: 'tools',
      confidence: 0.88,
      rejected: false,
      scores: { tools: 0.88, pause: 0.03, 'no-action': 0.09 },
    }
  }
  return {
    label: 'no-action',
    confidence: 0.85,
    rejected: false,
    scores: { tools: 0.07, pause: 0.08, 'no-action': 0.85 },
  }
}

export function classifyRules(hand: Landmark[]): Prediction {
  const features = extractFeatures(hand)
  if (!features) {
    return { label: 'no-action', confidence: 0, rejected: true, scores: zeroScores() }
  }
  return classifyRulesFromFeatures(features)
}

/**
 * Deterministic L2-regularized class-balanced multinomial logistic regression.
 * Standardization (mean/std) is computed strictly from the provided training samples.
 */
export function trainSoftmaxClassifier(
  samples: readonly FeatureSample[],
  trainedSessionIds: readonly string[],
  options?: { epochs?: number; lr?: number; l2?: number; trainedAtMs?: number },
): TrainedModel {
  const labels: GestureLabel[] = [...GESTURE_LABELS]
  const K = labels.length
  const D = FEATURE_DIM
  const N = samples.length
  if (N === 0) throw new Error('Cannot train on zero samples.')

  const classCounts = [0, 0, 0]
  const y = new Int32Array(N)
  for (let i = 0; i < N; i++) {
    const idx = labels.indexOf(samples[i].label)
    if (idx < 0) throw new Error(`Unknown label: ${samples[i].label}`)
    y[i] = idx
    classCounts[idx]++
  }
  for (let c = 0; c < K; c++) {
    if (classCounts[c] === 0) {
      throw new Error(`Missing training samples for class "${labels[c]}".`)
    }
  }

  // Fit z-score standardization strictly on training data.
  const mean = new Array<number>(D).fill(0)
  const std = new Array<number>(D).fill(0)
  for (let i = 0; i < N; i++) {
    const x = samples[i].features
    for (let j = 0; j < D; j++) mean[j] += x[j]
  }
  for (let j = 0; j < D; j++) mean[j] /= N
  for (let i = 0; i < N; i++) {
    const x = samples[i].features
    for (let j = 0; j < D; j++) {
      const diff = x[j] - mean[j]
      std[j] += diff * diff
    }
  }
  for (let j = 0; j < D; j++) {
    std[j] = Math.max(1e-4, Math.sqrt(std[j] / N))
  }

  const X: number[][] = samples.map(sample =>
    sample.features.map((val, j) => (val - mean[j]) / std[j]),
  )
  const sampleWeights = new Float64Array(N)
  let totalWeight = 0
  for (let i = 0; i < N; i++) {
    const w = N / (K * classCounts[y[i]])
    sampleWeights[i] = w
    totalWeight += w
  }

  const weights: number[][] = Array.from({ length: K }, () => new Array<number>(D).fill(0))
  const bias = new Array<number>(K).fill(0)
  const epochs = options?.epochs ?? 280
  const baseLr = options?.lr ?? 0.42
  const l2 = options?.l2 ?? 0.06
  const gradW: number[][] = Array.from({ length: K }, () => new Array<number>(D).fill(0))
  const gradB = new Array<number>(K).fill(0)
  const logits = new Array<number>(K).fill(0)

  for (let epoch = 0; epoch < epochs; epoch++) {
    for (let c = 0; c < K; c++) {
      gradB[c] = 0
      gradW[c].fill(0)
    }
    let loss = 0
    for (let i = 0; i < N; i++) {
      const xi = X[i]
      for (let c = 0; c < K; c++) {
        let sum = bias[c]
        const wc = weights[c]
        for (let j = 0; j < D; j++) sum += wc[j] * xi[j]
        logits[c] = sum
      }
      const probs = softmax(logits)
      const wi = sampleWeights[i] / totalWeight
      loss -= wi * Math.log(Math.max(probs[y[i]], 1e-12))
      for (let c = 0; c < K; c++) {
        const diff = (probs[c] - (c === y[i] ? 1 : 0)) * wi
        gradB[c] += diff
        const gwc = gradW[c]
        for (let j = 0; j < D; j++) gwc[j] += diff * xi[j]
      }
    }
    // Smooth cosine decay ensures reliable convergence without overshooting.
    const lr = baseLr * (0.15 + 0.85 * 0.5 * (1 + Math.cos((Math.PI * epoch) / epochs)))
    let maxStep = 0
    for (let c = 0; c < K; c++) {
      bias[c] -= lr * gradB[c]
      maxStep = Math.max(maxStep, Math.abs(gradB[c]))
      const wc = weights[c]
      const gwc = gradW[c]
      for (let j = 0; j < D; j++) {
        const regGrad = gwc[j] + l2 * wc[j]
        wc[j] -= lr * regGrad
        maxStep = Math.max(maxStep, Math.abs(regGrad))
      }
    }
    if (epoch > 40 && maxStep < 1e-4 && loss < 0.01) break
  }

  return {
    version: FEATURE_SCHEMA_VERSION,
    labels,
    featureDim: D,
    mean,
    std,
    weights,
    bias,
    trainedSessionIds: [...trainedSessionIds],
    trainedSampleCount: N,
    trainedAtMs: options?.trainedAtMs ?? Date.now(),
  }
}

export function isValidTrainedModel(model: unknown): model is TrainedModel {
  if (!model || typeof model !== 'object') return false
  const m = model as Partial<TrainedModel>
  return (
    m.version === FEATURE_SCHEMA_VERSION &&
    m.featureDim === FEATURE_DIM &&
    Array.isArray(m.labels) && m.labels.length === GESTURE_LABELS.length &&
    Array.isArray(m.mean) && m.mean.length === FEATURE_DIM &&
    Array.isArray(m.std) && m.std.length === FEATURE_DIM &&
    Array.isArray(m.weights) && m.weights.length === GESTURE_LABELS.length &&
    m.weights.every(row => Array.isArray(row) && row.length === FEATURE_DIM && row.every(Number.isFinite)) &&
    Array.isArray(m.bias) && m.bias.length === GESTURE_LABELS.length && m.bias.every(Number.isFinite) &&
    m.mean.every(Number.isFinite) && m.std.every(v => Number.isFinite(v) && v > 0)
  )
}

/** Run local learned classifier with confidence + margin safe rejection. */
export function predictSoftmax(
  model: TrainedModel,
  features: number[],
  minConfidence = DEFAULT_MIN_CONFIDENCE,
  minMargin = DEFAULT_MIN_MARGIN,
): Prediction {
  if (!isValidTrainedModel(model) || !isValidFeatureVector(features)) {
    return { label: 'no-action', confidence: 0, rejected: true, scores: zeroScores() }
  }
  const K = model.labels.length
  const D = model.featureDim
  const logits = new Array<number>(K)
  for (let c = 0; c < K; c++) {
    let sum = model.bias[c]
    const wc = model.weights[c]
    for (let j = 0; j < D; j++) {
      sum += wc[j] * ((features[j] - model.mean[j]) / model.std[j])
    }
    logits[c] = sum
  }
  const probs = softmax(logits)
  const scores = zeroScores()
  for (let c = 0; c < K; c++) {
    scores[model.labels[c]] = probs[c]
  }
  let topIdx = 0
  let secondProb = 0
  for (let c = 1; c < K; c++) {
    if (probs[c] > probs[topIdx]) {
      secondProb = probs[topIdx]
      topIdx = c
    } else if (probs[c] > secondProb) {
      secondProb = probs[c]
    }
  }
  const topLabel = model.labels[topIdx]
  const topProb = probs[topIdx]
  const margin = topProb - secondProb
  if (topLabel !== 'no-action' && (topProb < minConfidence || margin < minMargin)) {
    return { label: 'no-action', confidence: topProb, rejected: true, scores }
  }
  return { label: topLabel, confidence: topProb, rejected: false, scores }
}

export type GateOptions = {
  holdMs?: number
  minFrames?: number
  cooldownMs?: number
  releaseFrames?: number
  maxGapMs?: number
  minConfidence?: number
  minMargin?: number
}

export type GateStepResult = {
  emit: GestureAction | null
  candidate: GestureAction | null
  holdProgress: number
  coolingDown: boolean
}

/**
 * Temporal debounce + safe rejection gate shared by live inference and held-out
 * false-trigger evaluation. Never emits 'no-action', resets immediately on tracking
 * loss or long timestamp gaps, and enforces hold + release + cooldown.
 */
export class GestureGate {
  private holdMs: number
  private minFrames: number
  private cooldownMs: number
  private releaseFrames: number
  private maxGapMs: number
  private minConfidence: number
  private minMargin: number
  private pending: GestureAction | null = null
  private pendingSince = 0
  private pendingFrames = 0
  private lastNow = -Infinity
  private cooldownUntil = -Infinity
  private latchedAction: GestureAction | null = null
  private neutralFrames = 0

  constructor(options?: GateOptions) {
    this.holdMs = options?.holdMs ?? 420
    this.minFrames = options?.minFrames ?? 3
    this.cooldownMs = options?.cooldownMs ?? 1200
    this.releaseFrames = options?.releaseFrames ?? 2
    this.maxGapMs = options?.maxGapMs ?? 450
    this.minConfidence = options?.minConfidence ?? DEFAULT_MIN_CONFIDENCE
    this.minMargin = options?.minMargin ?? DEFAULT_MIN_MARGIN
  }

  reset(): void {
    this.pending = null
    this.pendingSince = 0
    this.pendingFrames = 0
    this.neutralFrames = 0
    this.latchedAction = null
    this.lastNow = -Infinity
  }

  step(prediction: Prediction | null, now: number): GateStepResult {
    if (!Number.isFinite(now)) {
      this.reset()
      return { emit: null, candidate: null, holdProgress: 0, coolingDown: false }
    }
    // Reject non-monotonic backwards timestamps safely.
    if (now < this.lastNow) {
      return { emit: null, candidate: null, holdProgress: 0, coolingDown: now < this.cooldownUntil }
    }
    // Tracking dropout gap clears any half-held gesture.
    if (this.lastNow !== -Infinity && now - this.lastNow > this.maxGapMs) {
      this.pending = null
      this.pendingFrames = 0
      this.pendingSince = 0
      this.neutralFrames = 0
    }
    this.lastNow = now

    const coolingDown = now < this.cooldownUntil
    const acceptedAction: GestureAction | null =
      prediction &&
      !prediction.rejected &&
      (prediction.label === 'tools' || prediction.label === 'pause') &&
      prediction.confidence >= this.minConfidence
        ? prediction.label
        : null

    if (!acceptedAction) {
      this.pending = null
      this.pendingFrames = 0
      this.pendingSince = 0
      this.neutralFrames++
      if (this.neutralFrames >= this.releaseFrames) {
        this.latchedAction = null
      }
      return { emit: null, candidate: null, holdProgress: 0, coolingDown }
    }

    this.neutralFrames = 0
    if (coolingDown || (this.latchedAction !== null && this.latchedAction === acceptedAction)) {
      this.pending = null
      this.pendingFrames = 0
      this.pendingSince = 0
      return { emit: null, candidate: acceptedAction, holdProgress: 0, coolingDown }
    }

    if (this.pending !== acceptedAction) {
      this.pending = acceptedAction
      this.pendingSince = now
      this.pendingFrames = 1
      const progress = this.holdMs <= 0 && this.minFrames <= 1 ? 1 : 0
      if (progress === 1) {
        this.cooldownUntil = now + this.cooldownMs
        this.latchedAction = acceptedAction
        this.pending = null
        this.pendingFrames = 0
        return { emit: acceptedAction, candidate: acceptedAction, holdProgress: 1, coolingDown: false }
      }
      return { emit: null, candidate: acceptedAction, holdProgress: 0, coolingDown: false }
    }

    this.pendingFrames++
    const elapsed = now - this.pendingSince
    const progress = Math.min(1, Math.max(0, this.holdMs > 0 ? elapsed / this.holdMs : 1))
    if (elapsed >= this.holdMs && this.pendingFrames >= this.minFrames) {
      this.cooldownUntil = now + this.cooldownMs
      this.latchedAction = acceptedAction
      this.pending = null
      this.pendingFrames = 0
      return { emit: acceptedAction, candidate: acceptedAction, holdProgress: 1, coolingDown: false }
    }
    return { emit: null, candidate: acceptedAction, holdProgress: progress, coolingDown: false }
  }
}

function emptyPerClass(): Record<GestureLabel, ClassMetrics> {
  const make = (): ClassMetrics => ({
    support: 0,
    correct: 0,
    accuracy: 0,
    predictedAs: { tools: 0, pause: 0, 'no-action': 0 },
  })
  return { tools: make(), pause: make(), 'no-action': make() }
}

export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[idx]
}

export function evaluatePredictor(
  modelName: 'rules' | 'learned',
  samples: readonly FeatureSample[],
  predict: (features: number[]) => Prediction,
  gateOptions?: GateOptions,
): ModelMetrics {
  const perClass = emptyPerClass()
  const latencies: number[] = []
  const ordered = [...samples].sort((a, b) => a.timestampMs - b.timestampMs)
  const gate = new GestureGate(gateOptions)
  let rawFalsePositives = 0
  let falseTriggers = 0
  let noActionSamples = 0
  let noActionDurationMs = 0
  let prevNoActionTs: number | null = null
  let totalCorrect = 0

  for (const sample of ordered) {
    const t0 = nowMs()
    const pred = predict(sample.features)
    const elapsed = nowMs() - t0
    latencies.push(Math.max(0, elapsed))

    const bucket = perClass[sample.label]
    bucket.support++
    bucket.predictedAs[pred.label]++
    if (pred.label === sample.label) {
      bucket.correct++
      totalCorrect++
    }

    if (sample.label === 'no-action') {
      noActionSamples++
      if (pred.label !== 'no-action') rawFalsePositives++
      if (prevNoActionTs !== null) {
        const dt = sample.timestampMs - prevNoActionTs
        if (dt > 0 && dt <= 1000) noActionDurationMs += dt
      } else {
        // Credit a nominal 100 ms sampling frame for an isolated no-action sample.
        noActionDurationMs += 100
      }
      prevNoActionTs = sample.timestampMs
      const step = gate.step(pred, sample.timestampMs)
      if (step.emit !== null) falseTriggers++
    } else {
      prevNoActionTs = null
      gate.step(null, sample.timestampMs)
    }
  }

  for (const label of GESTURE_LABELS) {
    const bucket = perClass[label]
    bucket.accuracy = bucket.support > 0 ? bucket.correct / bucket.support : 0
  }

  latencies.sort((a, b) => a - b)
  const avgLatencyMs = latencies.length > 0
    ? latencies.reduce((sum, v) => sum + v, 0) / latencies.length
    : 0
  const p95LatencyMs = percentile(latencies, 95)
  const noActionDurationMin = noActionDurationMs / 60000
  const falseTriggersPerMinute = noActionDurationMin > 0
    ? falseTriggers / noActionDurationMin
    : 0

  return {
    model: modelName,
    totalSamples: ordered.length,
    overallAccuracy: ordered.length > 0 ? totalCorrect / ordered.length : 0,
    perClass,
    rawFalsePositives,
    falseTriggers,
    noActionSamples,
    noActionDurationMin,
    falseTriggersPerMinute,
    avgLatencyMs,
    p95LatencyMs,
  }
}

/** Strict promotion gate: use learned predictions ONLY if they beat rules without more false triggers. */
export function shouldPromoteLearned(rules: ModelMetrics, learned: ModelMetrics): {
  promote: boolean
  reason: string
} {
  const noMoreFalseTriggers =
    learned.falseTriggers <= rules.falseTriggers &&
    learned.falseTriggersPerMinute <= rules.falseTriggersPerMinute + 1e-6

  const rulesActionCorrect = rules.perClass.tools.correct + rules.perClass.pause.correct
  const learnedActionCorrect = learned.perClass.tools.correct + learned.perClass.pause.correct
  const beatsRules =
    learned.overallAccuracy > rules.overallAccuracy + 1e-6 ||
    (learned.overallAccuracy >= rules.overallAccuracy - 1e-6 && learnedActionCorrect > rulesActionCorrect)

  if (!noMoreFalseTriggers) {
    return {
      promote: false,
      reason: `Kept rules: learned caused more false triggers (${learned.falseTriggersPerMinute.toFixed(1)}/min vs ${rules.falseTriggersPerMinute.toFixed(1)}/min).`,
    }
  }
  if (!beatsRules) {
    return {
      promote: false,
      reason: `Kept rules: learned (${(learned.overallAccuracy * 100).toFixed(1)}%) did not beat rules (${(rules.overallAccuracy * 100).toFixed(1)}%).`,
    }
  }
  return {
    promote: true,
    reason: `Promoted learned: ${(learned.overallAccuracy * 100).toFixed(1)}% vs rules ${(rules.overallAccuracy * 100).toFixed(1)}% with no added false triggers.`,
  }
}

/**
 * Train on all sessions except `holdoutSessionId`, evaluate both rules and learned
 * strictly on the held-out session, and apply the promotion gate.
 */
export function trainAndEvaluate(
  sessions: readonly RecordingSession[],
  holdoutSessionId: string,
  options?: { epochs?: number; lr?: number; l2?: number; gateOptions?: GateOptions; evaluatedAtMs?: number },
): TrainAndEvaluateResult {
  if (sessions.length < 2) {
    return { ok: false, reason: 'Record at least 2 sessions so evaluation uses a held-out session.' }
  }
  const holdout = sessions.find(s => s.id === holdoutSessionId)
  if (!holdout) {
    return { ok: false, reason: 'Select a valid held-out session.' }
  }
  if (holdout.samples.length === 0) {
    return { ok: false, reason: 'Held-out session has no recorded samples.' }
  }
  const trainSessions = sessions.filter(s => s.id !== holdoutSessionId && s.samples.length > 0)
  if (trainSessions.length === 0) {
    return { ok: false, reason: 'At least one non-empty training session is required.' }
  }
  const trainSamples = trainSessions.flatMap(s => s.samples)
  const counts = { tools: 0, pause: 0, 'no-action': 0 }
  for (const s of trainSamples) counts[s.label]++
  for (const label of GESTURE_LABELS) {
    if (counts[label] === 0) {
      return {
        ok: false,
        reason: `Training sessions need at least one "${label}" sample before training.`,
      }
    }
  }

  const timestamp = options?.evaluatedAtMs ?? Date.now()
  const model = trainSoftmaxClassifier(
    trainSamples,
    trainSessions.map(s => s.id),
    { epochs: options?.epochs, lr: options?.lr, l2: options?.l2, trainedAtMs: timestamp },
  )
  const rules = evaluatePredictor('rules', holdout.samples, classifyRulesFromFeatures, options?.gateOptions)
  const learned = evaluatePredictor(
    'learned',
    holdout.samples,
    features =>
      predictSoftmax(
        model,
        features,
        options?.gateOptions?.minConfidence ?? DEFAULT_MIN_CONFIDENCE,
        options?.gateOptions?.minMargin ?? DEFAULT_MIN_MARGIN,
      ),
    options?.gateOptions,
  )
  const decision = shouldPromoteLearned(rules, learned)

  return {
    ok: true,
    model,
    evaluation: {
      holdoutSessionId: holdout.id,
      holdoutSessionName: holdout.name,
      trainedSessionIds: trainSessions.map(s => s.id),
      trainedSampleCount: trainSamples.length,
      rules,
      learned,
      useLearned: decision.promote,
      decisionReason: decision.reason,
      evaluatedAtMs: timestamp,
    },
  }
}
