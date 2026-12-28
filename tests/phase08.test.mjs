import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  extractFeatures,
  FEATURE_DIM,
  isValidHand,
  pickPrimaryHand,
} from '../src/phase08/features.ts'
import {
  percentile,
  classifyRules,
  classifyRulesFromFeatures,
  GestureGate,
  predictSoftmax,
  shouldPromoteLearned,
  trainAndEvaluate,
  trainSoftmaxClassifier,
} from '../src/phase08/classifier.ts'
import {
  appendFeatureSample,
  clearAllPhase08Data,
  createEmptyState,
  createSession,
  deleteSample,
  deleteSession,
  grantConsent,
  loadPhase08State,
  savePhase08State,
  STORAGE_KEY,
} from '../src/phase08/storage.ts'

// Deterministic PRNG for repeatable synthetic landmark fixtures.
function makeRng(seed) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296 - 0.5
  }
}

function makeMemoryStorage() {
  const map = new Map()
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) },
  }
}

/**
 * Construct synthetic 21-point normalized MediaPipe hands.
 * Wrist is at (cx, cy, 0); scale sets palm height (~dist(0, 9)).
 */
function makeHand({
  pose = 'open-palm',
  cx = 0.5,
  cy = 0.65,
  scale = 0.16,
  jitter = 0,
  rng = null,
} = {}) {
  const j = () => (jitter > 0 && rng ? rng() * jitter : 0)
  const pt = (dx, dy, dz = 0) => ({
    x: cx + dx * scale + j(),
    y: cy + dy * scale + j(),
    z: dz * scale + j() * 0.4,
  })

  // Palm base landmarks (0=wrist, 5=index MCP, 9=middle MCP, 13=ring MCP, 17=pinky MCP)
  const wrist = pt(0, 0, 0)
  const idxMcp = pt(-0.42, -0.92, -0.02)
  const midMcp = pt(-0.08, -1.00, 0.00)
  const rngMcp = pt(0.26, -0.93, 0.01)
  const pnkMcp = pt(0.56, -0.78, 0.03)

  const finger = (mcp, xBase, dxExt, extended) => {
    if (extended) {
      return [
        pt(xBase + dxExt * 0.35, -1.42, -0.04),
        pt(xBase + dxExt * 0.68, -1.78, -0.07),
        pt(xBase + dxExt * 1.00, -2.10, -0.09),
      ]
    }
    // Curled finger folds back near/below the MCP knuckle.
    return [
      pt(xBase, -1.16, -0.14),
      pt(xBase, -0.90, -0.22),
      pt(xBase, -0.68, -0.18),
    ]
  }

  let thumb
  let indexF
  let middleF
  let ringF
  let pinkyF

  if (pose === 'open-palm') {
    thumb = [pt(-0.56, -0.28, -0.04), pt(-0.82, -0.58, -0.08), pt(-1.05, -0.84, -0.10), pt(-1.26, -1.06, -0.12)]
    indexF = finger(idxMcp, -0.42, -0.28, true)
    middleF = finger(midMcp, -0.08, 0.00, true)
    ringF = finger(rngMcp, 0.26, 0.22, true)
    pinkyF = finger(pnkMcp, 0.56, 0.42, true)
  } else if (pose === 'v-sign') {
    thumb = [pt(-0.48, -0.26, -0.06), pt(-0.52, -0.55, -0.14), pt(-0.22, -0.72, -0.20), pt(0.08, -0.74, -0.22)]
    indexF = finger(idxMcp, -0.42, -0.34, true)
    middleF = finger(midMcp, -0.08, 0.26, true)
    ringF = finger(rngMcp, 0.26, 0.0, false)
    pinkyF = finger(pnkMcp, 0.56, 0.0, false)
  } else if (pose === 'custom-l') {
    // Personalized "tools" gesture: thumb + index extended at 90 degrees, others curled.
    // The rigid V-sign rules baseline intentionally misses this pose.
    thumb = [pt(-0.58, -0.30, -0.03), pt(-0.92, -0.42, -0.06), pt(-1.28, -0.46, -0.08), pt(-1.60, -0.48, -0.09)]
    indexF = finger(idxMcp, -0.42, -0.06, true)
    middleF = finger(midMcp, -0.08, 0.0, false)
    ringF = finger(rngMcp, 0.26, 0.0, false)
    pinkyF = finger(pnkMcp, 0.56, 0.0, false)
  } else if (pose === 'point') {
    thumb = [pt(-0.45, -0.26, -0.05), pt(-0.48, -0.52, -0.13), pt(-0.26, -0.68, -0.18), pt(-0.08, -0.72, -0.20)]
    indexF = finger(idxMcp, -0.42, -0.02, true)
    middleF = finger(midMcp, -0.08, 0.0, false)
    ringF = finger(rngMcp, 0.26, 0.0, false)
    pinkyF = finger(pnkMcp, 0.56, 0.0, false)
  } else if (pose === 'relaxed') {
    thumb = [pt(-0.48, -0.24, -0.04), pt(-0.56, -0.50, -0.08), pt(-0.52, -0.74, -0.10), pt(-0.46, -0.92, -0.10)]
    indexF = [pt(-0.40, -1.24, -0.05), pt(-0.36, -1.32, -0.14), pt(-0.32, -1.20, -0.20)]
    middleF = [pt(-0.08, -1.30, -0.05), pt(-0.06, -1.36, -0.14), pt(-0.04, -1.24, -0.20)]
    ringF = [pt(0.24, -1.22, -0.05), pt(0.22, -1.26, -0.14), pt(0.20, -1.16, -0.20)]
    pinkyF = [pt(0.54, -1.04, -0.05), pt(0.50, -1.08, -0.13), pt(0.46, -1.00, -0.18)]
  } else {
    // fist
    thumb = [pt(-0.45, -0.26, -0.06), pt(-0.44, -0.54, -0.14), pt(-0.18, -0.68, -0.20), pt(0.08, -0.66, -0.20)]
    indexF = finger(idxMcp, -0.42, 0.0, false)
    middleF = finger(midMcp, -0.08, 0.0, false)
    ringF = finger(rngMcp, 0.26, 0.0, false)
    pinkyF = finger(pnkMcp, 0.56, 0.0, false)
  }

  return [
    wrist,
    ...thumb,
    idxMcp, ...indexF,
    midMcp, ...middleF,
    rngMcp, ...ringF,
    pnkMcp, ...pinkyF,
  ]
}

test('feature extraction validates hands and stays translation- and scale-invariant', () => {
  assert.equal(isValidHand([]), false)
  assert.equal(isValidHand(makeHand().slice(0, 20)), false)
  const nanHand = makeHand()
  nanHand[8].x = Number.NaN
  assert.equal(isValidHand(nanHand), false)
  assert.equal(extractFeatures(nanHand), null)

  // Collapsed tiny hand must be rejected safely.
  const tiny = makeHand({ scale: 0.01 })
  assert.equal(extractFeatures(tiny), null)

  const a = extractFeatures(makeHand({ pose: 'open-palm', cx: 0.32, cy: 0.72, scale: 0.12 }))
  const b = extractFeatures(makeHand({ pose: 'open-palm', cx: 0.68, cy: 0.58, scale: 0.21 }))
  assert.equal(a?.length, FEATURE_DIM)
  assert.equal(b?.length, FEATURE_DIM)
  for (let i = 0; i < FEATURE_DIM; i++) {
    assert.ok(Math.abs(a[i] - b[i]) < 0.002, `feature ${i} drifted: ${a[i]} vs ${b[i]}`)
  }

  // Primary hand picker chooses the larger valid hand and ignores corrupt entries.
  const small = makeHand({ pose: 'fist', scale: 0.08 })
  const big = makeHand({ pose: 'v-sign', scale: 0.19 })
  assert.equal(pickPrimaryHand([nanHand, small, big]), big)
  assert.equal(pickPrimaryHand([]), null)
})

test('rules baseline agrees between raw landmarks and extracted features', () => {
  for (const [pose, expected] of [
    ['open-palm', 'pause'],
    ['v-sign', 'tools'],
    ['fist', 'no-action'],
    ['point', 'no-action'],
    ['relaxed', 'no-action'],
    ['custom-l', 'no-action'],
  ]) {
    const hand = makeHand({ pose })
    const rawPred = classifyRules(hand)
    const featPred = classifyRulesFromFeatures(extractFeatures(hand))
    assert.equal(rawPred.label, expected, `raw ${pose}`)
    assert.equal(featPred.label, expected, `feat ${pose}`)
  }
})

test('consent gates storage, raw coordinates are stripped, and delete clears stale models', () => {
  const storage = makeMemoryStorage()
  let state = createEmptyState()

  // Refuse session creation and sample appending before explicit consent.
  assert.throws(() => createSession(state, 'Unauthorized', '', 's1'))
  assert.throws(() => appendFeatureSample(state, 's1', 'tools', extractFeatures(makeHand()), 100, 'x1'))
  assert.equal(savePhase08State(state, storage), true)
  assert.equal(storage.getItem(STORAGE_KEY), null)

  // Grant consent and store valid feature vectors alongside a rogue raw-landmark field.
  state = grantConsent(state, 1000)
  const created = createSession(state, 'Morning', 'Desk lamp', 's1', 1000)
  state = created.state
  const sampleFeatures = extractFeatures(makeHand({ pose: 'open-palm' }))
  state = appendFeatureSample(state, 's1', 'pause', sampleFeatures, 1000, 'p1')
  state.sessions[0].samples[0].rawLandmarks = makeHand({ pose: 'open-palm' })
  state.sessions[0].samples[0].image = 'data:image/png;base64,fake'

  assert.equal(savePhase08State(state, storage), true)
  const serialized = storage.getItem(STORAGE_KEY)
  assert.ok(serialized)
  assert.equal(serialized.includes('rawLandmarks'), false)
  assert.equal(serialized.includes('data:image'), false)

  const reloaded = loadPhase08State(storage)
  assert.equal(reloaded.consent.granted, true)
  assert.equal(reloaded.sessions.length, 1)
  assert.equal(reloaded.sessions[0].samples[0].features.length, FEATURE_DIM)

  // Deleting a sample or session invalidates stale models/evaluations.
  const withFakeModel = {
    ...reloaded,
    model: trainSoftmaxClassifier([
      { id: 'a', sessionId: 's1', label: 'tools', features: extractFeatures(makeHand({ pose: 'v-sign' })), timestampMs: 1 },
      { id: 'b', sessionId: 's1', label: 'pause', features: extractFeatures(makeHand({ pose: 'open-palm' })), timestampMs: 2 },
      { id: 'c', sessionId: 's1', label: 'no-action', features: extractFeatures(makeHand({ pose: 'fist' })), timestampMs: 3 },
    ], ['s1']),
    evaluation: {
      holdoutSessionId: 's2', holdoutSessionName: 'S2', trainedSessionIds: ['s1'], trainedSampleCount: 3,
      rules: null, learned: null, useLearned: true, decisionReason: 'test', evaluatedAtMs: 1,
    },
    useLearned: true,
  }
  const afterSampleDel = deleteSample(withFakeModel, 's1', 'p1')
  assert.equal(afterSampleDel.sessions[0].samples.length, 0)
  assert.equal(afterSampleDel.model, null)
  assert.equal(afterSampleDel.useLearned, false)

  const afterSessDel = deleteSession(withFakeModel, 's1')
  assert.equal(afterSessDel.sessions.length, 0)
  assert.equal(afterSessDel.model, null)
  assert.equal(afterSessDel.useLearned, false)

  const cleared = clearAllPhase08Data(storage)
  assert.equal(cleared.consent.granted, false)
  assert.equal(storage.getItem(STORAGE_KEY), null)
})

test('learned classifier beats rules on personalized gesture in a held-out session without extra false triggers', () => {
  const buildSession = (id, name, seed, cx, cy, scale) => {
    const rng = makeRng(seed)
    let state = grantConsent(createEmptyState(), 0)
    state = createSession(state, name, `scale=${scale}`, id, 0).state
    let t = 0
    const add = (pose, label, count) => {
      for (let i = 0; i < count; i++) {
        const hand = makeHand({ pose, cx, cy, scale, jitter: 0.008, rng })
        state = appendFeatureSample(state, id, label, extractFeatures(hand), t, `${id}-${t}`)
        t += 100
      }
    }
    add('custom-l', 'tools', 18)
    add('open-palm', 'pause', 18)
    add('fist', 'no-action', 12)
    add('point', 'no-action', 12)
    add('relaxed', 'no-action', 12)
    return state.sessions[0]
  }

  const s1 = buildSession('s1', 'Day 1 Morning', 101, 0.42, 0.66, 0.14)
  const s2 = buildSession('s2', 'Day 1 Evening', 202, 0.58, 0.62, 0.19)
  const s3 = buildSession('s3', 'Day 2 Holdout', 303, 0.50, 0.70, 0.16)

  const res = trainAndEvaluate([s1, s2, s3], 's3')
  assert.equal(res.ok, true)
  // Rules miss the personalized L-shape tools pose; learned adapts cleanly on held-out Day 2.
  assert.equal(res.evaluation.rules.perClass.tools.accuracy, 0)
  assert.ok(res.evaluation.learned.perClass.tools.accuracy >= 0.9, `expected tools>=0.9, got ${res.evaluation.learned.perClass.tools.accuracy}`)
  assert.ok(res.evaluation.learned.perClass.pause.accuracy >= 0.9)
  assert.ok(res.evaluation.learned.perClass['no-action'].accuracy >= 0.9)
  assert.equal(res.evaluation.learned.falseTriggers, 0)
  assert.equal(res.evaluation.rules.falseTriggers, 0)
  assert.equal(res.evaluation.useLearned, true)
  assert.ok(res.evaluation.learned.overallAccuracy > res.evaluation.rules.overallAccuracy)
  assert.ok(res.evaluation.learned.avgLatencyMs >= 0)
  assert.ok(Number.isFinite(res.evaluation.learned.p95LatencyMs) && res.evaluation.learned.p95LatencyMs >= 0)
})

test('nearest-rank p95 excludes isolated scheduling delays even when they raise the mean',()=>{
  const samples=[...Array(19).fill(1),1000]
  assert.equal(percentile(samples,95),1)
  assert.equal(percentile(samples,100),1000)
  assert.equal(percentile(Array.from({length:100},(_,i)=>i+1),95),95)
})

test('promotion gate rejects learned models that add false triggers or fail to beat rules', () => {
  const base = (overall, toolsCorrect, pauseCorrect, ft, ftpm) => ({
    model: 'rules',
    totalSamples: 60,
    overallAccuracy: overall,
    perClass: {
      tools: { support: 20, correct: toolsCorrect, accuracy: toolsCorrect / 20, predictedAs: { tools: toolsCorrect, pause: 0, 'no-action': 20 - toolsCorrect } },
      pause: { support: 20, correct: pauseCorrect, accuracy: pauseCorrect / 20, predictedAs: { tools: 0, pause: pauseCorrect, 'no-action': 20 - pauseCorrect } },
      'no-action': { support: 20, correct: 20, accuracy: 1, predictedAs: { tools: 0, pause: 0, 'no-action': 20 } },
    },
    rawFalsePositives: ft,
    falseTriggers: ft,
    noActionSamples: 20,
    noActionDurationMin: 0.5,
    falseTriggersPerMinute: ftpm,
    avgLatencyMs: 0.05,
    p95LatencyMs: 0.1,
  })

  // Higher accuracy, but adds 1 false trigger -> MUST stay on rules.
  const noisier = shouldPromoteLearned(base(0.65, 0, 20, 0, 0), { ...base(0.95, 19, 20, 1, 2.0), model: 'learned' })
  assert.equal(noisier.promote, false)
  assert.match(noisier.reason, /false triggers/i)

  // Same accuracy & same false triggers -> MUST stay on rules.
  const tie = shouldPromoteLearned(base(0.90, 17, 19, 0, 0), { ...base(0.90, 17, 19, 0, 0), model: 'learned' })
  assert.equal(tie.promote, false)

  // Higher accuracy & equal false triggers -> promote learned.
  const win = shouldPromoteLearned(base(0.70, 2, 20, 0, 0), { ...base(0.95, 18, 20, 0, 0), model: 'learned' })
  assert.equal(win.promote, true)

  // Fewer than 2 sessions refuses evaluation.
  const single = trainAndEvaluate([], 's1')
  assert.equal(single.ok, false)
})

test('GestureGate debounces spikes, enforces cooldown + release latch, handles dropouts, and rejects low confidence', () => {
  const gate = new GestureGate({ holdMs: 400, minFrames: 3, cooldownMs: 1000, releaseFrames: 2, maxGapMs: 350, minConfidence: 0.7 })
  const tools = { label: 'tools', confidence: 0.9, rejected: false, scores: { tools: 0.9, pause: 0.05, 'no-action': 0.05 } }
  const lowConf = { label: 'tools', confidence: 0.55, rejected: true, scores: { tools: 0.55, pause: 0.25, 'no-action': 0.20 } }
  const none = { label: 'no-action', confidence: 0.9, rejected: false, scores: { tools: 0.05, pause: 0.05, 'no-action': 0.9 } }

  // Short spike never triggers.
  assert.equal(gate.step(tools, 0).emit, null)
  assert.equal(gate.step(tools, 120).emit, null)
  assert.equal(gate.step(lowConf, 240).emit, null)

  // Tracking gap resets prior pending hold; t=1000 starts a fresh hold with holdProgress=0.
  assert.equal(gate.step(tools, 300).emit, null)
  assert.equal(gate.step(tools, 420).emit, null)
  const afterGap = gate.step(tools, 1000) // gap of 580 ms resets previous 2 frames
  assert.equal(afterGap.emit, null)
  assert.equal(afterGap.holdProgress, 0)

  // Backwards non-monotonic timestamp is ignored safely.
  assert.equal(gate.step(tools, 950).emit, null)

  // Explicit tracking loss resets again before the clean sustained hold test.
  assert.equal(gate.step(null, 1050).emit, null)

  // Proper sustained hold emits exactly once.
  assert.equal(gate.step(tools, 1100).emit, null)
  assert.equal(gate.step(tools, 1250).emit, null)
  assert.equal(gate.step(tools, 1450).emit, null)
  assert.equal(gate.step(tools, 1520).emit, 'tools')

  // Continuing to hold past cooldown must NOT re-emit without neutral release.
  assert.equal(gate.step(tools, 2700).emit, null)
  assert.equal(gate.step(tools, 3200).emit, null)

  // Two neutral frames release latch so a fresh intentional gesture can fire.
  assert.equal(gate.step(none, 3300).emit, null)
  assert.equal(gate.step(none, 3400).emit, null)
  assert.equal(gate.step(tools, 3500).emit, null)
  assert.equal(gate.step(tools, 3700).emit, null)
  assert.equal(gate.step(tools, 3920).emit, 'tools')

  // Safe rejection in predictSoftmax rejects low-confidence and low-margin action predictions.
  const model = trainSoftmaxClassifier([
    { id: '1', sessionId: 's', label: 'tools', features: extractFeatures(makeHand({ pose: 'v-sign' })), timestampMs: 1 },
    { id: '2', sessionId: 's', label: 'pause', features: extractFeatures(makeHand({ pose: 'open-palm' })), timestampMs: 2 },
    { id: '3', sessionId: 's', label: 'no-action', features: extractFeatures(makeHand({ pose: 'fist' })), timestampMs: 3 },
  ], ['s'], { epochs: 1 })
  model.weights = model.weights.map(row => row.map(() => 0))
  model.bias = [0.25, 0.0, 0.0] // softmax ≈ [0.39, 0.30, 0.30] -> low confidence & margin
  const lowConfPred = predictSoftmax(model, extractFeatures(makeHand({ pose: 'v-sign' })), 0.70, 0.20)
  assert.equal(lowConfPred.label, 'no-action')
  assert.equal(lowConfPred.rejected, true)

  model.bias = [1.0, 0.85, -10.0] // high-ish top prob (~0.54) but narrow margin (~0.07 < 0.20)
  const lowMarginPred = predictSoftmax(model, extractFeatures(makeHand({ pose: 'v-sign' })), 0.50, 0.20)
  assert.equal(lowMarginPred.label, 'no-action')
  assert.equal(lowMarginPred.rejected, true)
})

test('phase08 modules contain no camera acquisition, network calls, or app commands', () => {
  const dir = path.resolve('src/phase08')
  const files = fs.readdirSync(dir)
  assert.ok(files.includes('Trainer.tsx'))
  const forbidden = [/getUserMedia/i, /\bfetch\s*\(/, /window\.jarvis/i, /XMLHttpRequest/i, /\bWebSocket\b/i, /\bspawn\s*\(/]
  for (const file of files) {
    const content = fs.readFileSync(path.join(dir, file), 'utf8')
    for (const pattern of forbidden) {
      assert.equal(pattern.test(content), false, `${file} matched forbidden pattern ${pattern}`)
    }
  }
  const trainerSource = fs.readFileSync(path.join(dir, 'Trainer.tsx'), 'utf8')
  assert.match(trainerSource, /export function Trainer\s*\(/)
})
