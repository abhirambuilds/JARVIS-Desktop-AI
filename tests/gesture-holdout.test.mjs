import test from 'node:test'
import assert from 'node:assert/strict'
import { extractFeatures } from '../src/phase08/features.ts'
import {
  classifyRulesFromFeatures,
  DEFAULT_MIN_CONFIDENCE,
  DEFAULT_MIN_MARGIN,
  GestureGate,
  predictSoftmax,
  shouldPromoteLearned,
  trainAndEvaluate,
} from '../src/phase08/classifier.ts'
import {
  appendFeatureSample,
  createEmptyState,
  createSession,
  grantConsent,
} from '../src/phase08/storage.ts'

function makeRng(seed) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296 - 0.5
  }
}

function makeHand({ pose = 'open-palm', cx = 0.5, cy = 0.65, scale = 0.16, jitter = 0, rng = null } = {}) {
  const j = () => (jitter > 0 && rng ? rng() * jitter : 0)
  const pt = (dx, dy, dz = 0) => ({ x: cx + dx * scale + j(), y: cy + dy * scale + j(), z: dz * scale + j() * 0.4 })
  const wrist = pt(0, 0, 0)
  const idxMcp = pt(-0.42, -0.92, -0.02)
  const midMcp = pt(-0.08, -1.00, 0.0)
  const rngMcp = pt(0.26, -0.93, 0.01)
  const pnkMcp = pt(0.56, -0.78, 0.03)
  const finger = (xBase, dxExt, extended) => extended
    ? [pt(xBase + dxExt * 0.35, -1.42, -0.04), pt(xBase + dxExt * 0.68, -1.78, -0.07), pt(xBase + dxExt * 1.0, -2.1, -0.09)]
    : [pt(xBase, -1.16, -0.14), pt(xBase, -0.90, -0.22), pt(xBase, -0.68, -0.18)]

  let thumb, indexF, middleF, ringF, pinkyF
  if (pose === 'open-palm') {
    thumb = [pt(-0.56, -0.28, -0.04), pt(-0.82, -0.58, -0.08), pt(-1.05, -0.84, -0.1), pt(-1.26, -1.06, -0.12)]
    indexF = finger(-0.42, -0.28, true); middleF = finger(-0.08, 0, true); ringF = finger(0.26, 0.22, true); pinkyF = finger(0.56, 0.42, true)
  } else if (pose === 'custom-l') {
    thumb = [pt(-0.58, -0.3, -0.03), pt(-0.92, -0.42, -0.06), pt(-1.28, -0.46, -0.08), pt(-1.6, -0.48, -0.09)]
    indexF = finger(-0.42, -0.06, true); middleF = finger(-0.08, 0, false); ringF = finger(0.26, 0, false); pinkyF = finger(0.56, 0, false)
  } else if (pose === 'v-sign') {
    thumb = [pt(-0.48, -0.26, -0.06), pt(-0.52, -0.55, -0.14), pt(-0.22, -0.72, -0.2), pt(0.08, -0.74, -0.22)]
    indexF = finger(-0.42, -0.34, true); middleF = finger(-0.08, 0.26, true); ringF = finger(0.26, 0, false); pinkyF = finger(0.56, 0, false)
  } else if (pose === 'point') {
    thumb = [pt(-0.45, -0.26, -0.05), pt(-0.48, -0.52, -0.13), pt(-0.26, -0.68, -0.18), pt(-0.08, -0.72, -0.2)]
    indexF = finger(-0.42, -0.02, true); middleF = finger(-0.08, 0, false); ringF = finger(0.26, 0, false); pinkyF = finger(0.56, 0, false)
  } else if (pose === 'wave') {
    thumb = [pt(-0.5, -0.28, -0.04), pt(-0.7, -0.54, -0.08), pt(-0.84, -0.76, -0.1), pt(-0.92, -0.94, -0.1)]
    indexF = [pt(-0.36, -1.3, -0.03), pt(-0.28, -1.5, -0.06), pt(-0.18, -1.62, -0.08)]
    middleF = [pt(-0.04, -1.34, -0.03), pt(0.02, -1.52, -0.06), pt(0.08, -1.64, -0.08)]
    ringF = [pt(0.24, -1.24, -0.05), pt(0.26, -1.36, -0.1), pt(0.26, -1.32, -0.15)]
    pinkyF = [pt(0.52, -1.04, -0.05), pt(0.5, -1.1, -0.12), pt(0.48, -1.04, -0.16)]
  } else {
    thumb = [pt(-0.45, -0.26, -0.06), pt(-0.44, -0.54, -0.14), pt(-0.18, -0.68, -0.2), pt(0.08, -0.66, -0.2)]
    indexF = finger(-0.42, 0, false); middleF = finger(-0.08, 0, false); ringF = finger(0.26, 0, false); pinkyF = finger(0.56, 0, false)
  }
  return [wrist, ...thumb, idxMcp, ...indexF, midMcp, ...middleF, rngMcp, ...ringF, pnkMcp, ...pinkyF]
}

function buildSession(id, name, seed, { toolsPose = 'custom-l', scales = [0.14, 0.17], jitter = 0.01 } = {}) {
  const rng = makeRng(seed)
  let state = grantConsent(createEmptyState(), 0)
  state = createSession(state, name, `jitter=${jitter}`, id, 0).state
  let t = 0
  const push = (pose, label, count) => {
    for (let i = 0; i < count; i++) {
      const sc = scales[i % scales.length]
      const cx = 0.35 + ((i * 37) % 30) / 100
      const cy = 0.55 + ((i * 19) % 20) / 100
      const f = extractFeatures(makeHand({ pose, cx, cy, scale: sc, jitter, rng }))
      if (f) state = appendFeatureSample(state, id, label, f, t, `${id}-${t}`)
      t += 100
    }
  }
  push(toolsPose, 'tools', 24)
  push('open-palm', 'pause', 24)
  push('fist', 'no-action', 20)
  push('point', 'no-action', 20)
  push('wave', 'no-action', 20)
  return state.sessions[0]
}

function measureTimeToTrigger(predictFn, pose, { seed = 999, jitter = 0.008, scale = 0.16, dropEvery = 0 } = {}) {
  const rng = makeRng(seed)
  const gate = new GestureGate()
  const onset = 200
  let t = 0
  for (let frame = 0; frame < 30; frame++) {
    t = frame * 100
    const dropped = dropEvery > 0 && frame >= 2 && (frame % dropEvery === 0)
    const hand = t < onset
      ? makeHand({ pose: 'fist', scale, jitter, rng })
      : dropped ? null : makeHand({ pose, scale, jitter, rng })
    const pred = hand ? predictFn(extractFeatures(hand)) : null
    const step = gate.step(pred, t)
    if (step.emit) return { emitted: step.emit, latencyFromOnsetMs: t - onset }
  }
  return { emitted: null, latencyFromOnsetMs: null }
}

test('held-out evaluation across jitter, varied hand sizes, missing frames, and ordinary movement', t => {
  const s1 = buildSession('s1', 'Day 1 Morning', 11, { toolsPose: 'custom-l', scales: [0.11, 0.15, 0.20], jitter: 0.009 })
  const s2 = buildSession('s2', 'Day 1 Night', 22, { toolsPose: 'custom-l', scales: [0.12, 0.18, 0.23], jitter: 0.011 })
  // Holdout includes larger jitter, wider hand sizes (0.09..0.24), and ordinary motion ('wave', 'point', 'fist').
  const holdout = buildSession('s3', 'Day 2 Holdout', 33, { toolsPose: 'custom-l', scales: [0.09, 0.14, 0.20, 0.24], jitter: 0.015 })

  const res = trainAndEvaluate([s1, s2, holdout], 's3')
  assert.equal(res.ok, true)
  const { rules, learned, useLearned, decisionReason } = res.evaluation

  t.diagnostic(`RULES  overall=${(rules.overallAccuracy * 100).toFixed(1)}% tools=${(rules.perClass.tools.accuracy * 100).toFixed(1)}% pause=${(rules.perClass.pause.accuracy * 100).toFixed(1)}% no-action=${(rules.perClass['no-action'].accuracy * 100).toFixed(1)}% fp/min=${rules.falseTriggersPerMinute.toFixed(1)} avg=${rules.avgLatencyMs.toFixed(3)}ms p95=${rules.p95LatencyMs.toFixed(3)}ms`)
  t.diagnostic(`LEARN  overall=${(learned.overallAccuracy * 100).toFixed(1)}% tools=${(learned.perClass.tools.accuracy * 100).toFixed(1)}% pause=${(learned.perClass.pause.accuracy * 100).toFixed(1)}% no-action=${(learned.perClass['no-action'].accuracy * 100).toFixed(1)}% fp/min=${learned.falseTriggersPerMinute.toFixed(1)} avg=${learned.avgLatencyMs.toFixed(3)}ms p95=${learned.p95LatencyMs.toFixed(3)}ms`)
  t.diagnostic(`GATE   useLearned=${useLearned} reason=${decisionReason}`)

  assert.equal(useLearned, true)
  assert.ok(learned.perClass.tools.accuracy >= 0.85)
  assert.ok(learned.perClass.pause.accuracy >= 0.85)
  assert.ok(learned.perClass['no-action'].accuracy >= 0.9)
  assert.ok(learned.falseTriggersPerMinute <= rules.falseTriggersPerMinute)

  // Measure time-to-trigger cleanly & with missing frames (drop every 4th frame prevents false early firing).
  const learnedPred = f => predictSoftmax(res.model, f, DEFAULT_MIN_CONFIDENCE, DEFAULT_MIN_MARGIN)
  const cleanTools = measureTimeToTrigger(learnedPred, 'custom-l', { seed: 501 })
  const cleanPause = measureTimeToTrigger(learnedPred, 'open-palm', { seed: 502 })
  const droppedTools = measureTimeToTrigger(learnedPred, 'custom-l', { seed: 503, dropEvery: 4 })
  const rulesPause = measureTimeToTrigger(classifyRulesFromFeatures, 'open-palm', { seed: 504 })

  t.diagnostic(`TIME   learned tools=${cleanTools.latencyFromOnsetMs}ms | learned pause=${cleanPause.latencyFromOnsetMs}ms | rules pause=${rulesPause.latencyFromOnsetMs}ms | dropped(every 4th) tools=${String(droppedTools.emitted)}`)

  assert.equal(cleanTools.emitted, 'tools')
  assert.equal(cleanPause.emitted, 'pause')
  assert.ok(cleanTools.latencyFromOnsetMs >= 400 && cleanTools.latencyFromOnsetMs <= 700)
  // Dropping every 4th frame prevents reaching the 420 ms continuous hold window -> safe non-trigger.
  assert.equal(droppedTools.emitted, null)
})

test('promotion gate rejects a learned classifier trained on worse/flipped labels vs rules baseline', t => {
  // Train on standard V-sign tools + open-palm pause, BUT corrupt training labels (swap tools & pause)!
  const bad1 = buildSession('b1', 'Bad Train 1', 71, { toolsPose: 'v-sign', jitter: 0.008 })
  for (const sample of bad1.samples) {
    if (sample.label === 'tools') sample.label = 'pause'
    else if (sample.label === 'pause') sample.label = 'tools'
  }
  const cleanHoldout = buildSession('b2', 'Clean Holdout', 72, { toolsPose: 'v-sign', jitter: 0.008 })

  const res = trainAndEvaluate([bad1, cleanHoldout], 'b2')
  assert.equal(res.ok, true)
  t.diagnostic(`BAD_MODEL rules=${(res.evaluation.rules.overallAccuracy * 100).toFixed(1)}% learned=${(res.evaluation.learned.overallAccuracy * 100).toFixed(1)}% useLearned=${res.evaluation.useLearned} reason=${res.evaluation.decisionReason}`)

  assert.ok(res.evaluation.learned.overallAccuracy < res.evaluation.rules.overallAccuracy)
  assert.equal(res.evaluation.useLearned, false)

  // Direct check: identical accuracy with extra false triggers also rejected.
  const veto = shouldPromoteLearned(
    { ...res.evaluation.rules, overallAccuracy: 0.85, falseTriggers: 0, falseTriggersPerMinute: 0 },
    { ...res.evaluation.learned, overallAccuracy: 0.99, falseTriggers: 1, falseTriggersPerMinute: 6 },
  )
  assert.equal(veto.promote, false)
})
