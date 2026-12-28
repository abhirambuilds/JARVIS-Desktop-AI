import test from 'node:test'
import assert from 'node:assert/strict'
import {extractFeatures, FEATURE_DIM, FEATURE_SCHEMA_VERSION, isValidHand} from '../src/phase08/features.ts'
import {trainAndEvaluate} from '../src/phase08/classifier.ts'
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

function memoryStorage(initial = {}, throwOnSet = false) {
  const map = new Map(Object.entries(initial))
  return {
    map,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (throwOnSet) throw new Error('QuotaExceededError')
      map.set(k, v)
    },
    removeItem: k => { map.delete(k) },
  }
}

function makeVec(seed) {
  return Array.from({length: FEATURE_DIM}, (_, i) => Math.round((Math.sin(seed + i * 0.4) * 0.3 + (seed > 0 ? 1.1 : 0.4)) * 1000) / 1000)
}

test('corrupted, unsupported-version, unconsented, and raw-landmark profiles fail safely', () => {
  assert.equal(loadPhase08State(memoryStorage({[STORAGE_KEY]: '{not-json'})).consent.granted, false)
  assert.equal(loadPhase08State(memoryStorage({[STORAGE_KEY]: JSON.stringify({version: 999, consent: {granted: true}})})).consent.granted, false)

  // Unconsented state cannot persist feature data and clears existing key
  const store = memoryStorage({[STORAGE_KEY]: 'stale'})
  const empty = createEmptyState()
  assert.equal(savePhase08State(empty, store), true)
  assert.equal(store.getItem(STORAGE_KEY), null)

  // Raw landmarks / extra properties are stripped by whitelist sanitizer on save & load
  let state = grantConsent(empty)
  state = createSession(state, 'S1', 'Desk lamp', 's1', 100).state
  state = appendFeatureSample(state, 's1', 'tools', makeVec(1), 100, 'x1')
  const poisoned = {
    ...state,
    sessions: [{
      ...state.sessions[0],
      rawVideo: 'secret-frame',
      samples: [{...state.sessions[0].samples[0], rawLandmarks: [{x: 0.5, y: 0.5, z: 0}]}],
    }],
  }
  const s2 = memoryStorage()
  assert.equal(savePhase08State(poisoned, s2), true)
  const rawSaved = s2.getItem(STORAGE_KEY)
  assert.equal(rawSaved.includes('rawLandmarks'), false)
  assert.equal(rawSaved.includes('rawVideo'), false)
  assert.equal(loadPhase08State(s2).version, FEATURE_SCHEMA_VERSION)
})

test('storage write failures return false without corrupting memory', () => {
  const failing = memoryStorage({}, true)
  const state = grantConsent(createEmptyState())
  assert.equal(savePhase08State(state, failing), false)
  assert.equal(clearAllPhase08Data(failing).consent.granted, false)
})

test('incomplete sessions, imbalanced labels, and missing/NaN frames are rejected cleanly', () => {
  // Missing/NaN/out-of-range hand landmarks
  assert.equal(isValidHand([]), false)
  const nanHand = Array.from({length: 21}, () => ({x: Number.NaN, y: 0.5, z: 0}))
  assert.equal(isValidHand(nanHand), false)
  assert.equal(extractFeatures(nanHand), null)
  const hugeHand = Array.from({length: 21}, () => ({x: 5, y: 0.5, z: 0}))
  assert.equal(isValidHand(hugeHand), false)

  // Single session cannot run holdout
  let state = grantConsent(createEmptyState())
  state = createSession(state, 'OnlyOne', '', 's1', 1).state
  state = appendFeatureSample(state, 's1', 'tools', makeVec(1), 100, 'a1')
  assert.equal(trainAndEvaluate(state.sessions, 's1').ok, false)

  // Empty holdout session rejected
  state = createSession(state, 'EmptyHoldout', '', 's2', 2).state
  assert.equal(trainAndEvaluate(state.sessions, 's2').ok, false)

  // Imbalanced training session missing pause and no-action rejected
  state = appendFeatureSample(state, 's2', 'tools', makeVec(1), 200, 'a2')
  const res = trainAndEvaluate(state.sessions, 's2')
  assert.equal(res.ok, false)
  assert.match(res.reason, /pause|no-action/i)
})

test('deleting a sample or session invalidates stale trained model and evaluation', () => {
  let state = grantConsent(createEmptyState())
  state = createSession(state, 'Train', 'Window', 's1', 1).state
  state = createSession(state, 'Holdout', 'Lamp', 's2', 2).state
  for (let i = 0; i < 6; i++) {
    state = appendFeatureSample(state, 's1', 'tools', makeVec(2 + i * 0.01), i * 100, `t1-${i}`)
    state = appendFeatureSample(state, 's1', 'pause', makeVec(-2 - i * 0.01), 700 + i * 100, `p1-${i}`)
    state = appendFeatureSample(state, 's1', 'no-action', makeVec(0 + i * 0.01), 1400 + i * 100, `n1-${i}`)
    state = appendFeatureSample(state, 's2', 'tools', makeVec(2 + i * 0.02), i * 100, `t2-${i}`)
    state = appendFeatureSample(state, 's2', 'pause', makeVec(-2 - i * 0.02), 700 + i * 100, `p2-${i}`)
    state = appendFeatureSample(state, 's2', 'no-action', makeVec(0 + i * 0.02), 1400 + i * 100, `n2-${i}`)
  }
  const trained = trainAndEvaluate(state.sessions, 's2')
  assert.equal(trained.ok, true)
  const withModel = {...state, model: trained.model, evaluation: trained.evaluation, useLearned: true}

  // Deleting one sample invalidates model/evaluation
  const afterSample = deleteSample(withModel, 's1', 't1-0')
  assert.equal(afterSample.model, null)
  assert.equal(afterSample.evaluation, null)
  assert.equal(afterSample.useLearned, false)

  // Deleting a training session invalidates model/evaluation
  const afterSess = deleteSession(withModel, 's1')
  assert.equal(afterSess.model, null)
  assert.equal(afterSess.evaluation, null)
  assert.equal(afterSess.useLearned, false)

  // Appending new data to a trained session also invalidates stale model/evaluation
  const afterAppend = appendFeatureSample(withModel, 's1', 'tools', makeVec(2.1), 5000, 'new-t')
  assert.equal(afterAppend.model, null)
  assert.equal(afterAppend.evaluation, null)
  assert.equal(afterAppend.useLearned, false)
})
