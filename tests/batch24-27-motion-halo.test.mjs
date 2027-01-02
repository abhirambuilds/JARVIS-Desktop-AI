import test from 'node:test'
import assert from 'node:assert/strict'
import { AnimationRegistry, resolveMotionPreset } from '../src/motion/system.ts'
import { TurnStageTracker } from '../src/motion/stage-tracker.ts'
import { applyTranscriptRevision } from '../src/motion/transcript-diff.ts'
import { buildPhraseCaptions, revealStreamSlice } from '../src/motion/stream-reveal.ts'
import { evaluateFrameBudget } from '../src/motion/governor.ts'
import { matchEquationSteps } from '../src/motion/step-algebra.ts'
import { ActionChoreographer } from '../src/motion/action-choreo.ts'
import { clampRadialCenter, evaluatePinchState, landmarkVisualState, trailLengthForSpeed, validateReachSweep } from '../src/halo-spatial-metrics.ts'

test('232/243/244/245/246/247: motion registry, transcript diff, stage collapse & captions', () => {
  const reg = new AnimationRegistry()
  let stopped = 0
  reg.register('earth', () => stopped++)
  reg.stopAll()
  assert.equal(stopped, 1)
  assert.equal(reg.activeCount(), 0)
  assert.equal(resolveMotionPreset('full', true), 'reduced')

  let tr = { seq: 1, stable: 'తె', provisional: 'లుగు' }
  tr = applyTranscriptRevision(tr, { seq: 0, text: 'stale', final: false }) // rejected!
  assert.equal(tr.seq, 1)
  tr = applyTranscriptRevision(tr, { seq: 2, text: 'తెలుగు 10 μF', final: true })
  assert.equal(tr.stable, 'తెలుగు 10 μF')
  assert.equal(tr.provisional, '')

  const tracker = new TurnStageTracker()
  tracker.enter('recognizing', 10)
  tracker.enter('speaking', 200)
  const col = tracker.collapseOnInterrupt(350)
  assert.equal(col.collapsed, true)
  assert.equal(col.resumeActionAllowed, false)
  assert.equal(tracker.enter('speaking', 500), false)

  assert.equal(revealStreamSlice('Short reply.', 0, false, false), 'Short reply.')
  assert.equal(buildPhraseCaptions('First. Second.', 2000, 1).length, 2)
})

test('252-260: confidence fade, pinch hysteresis, radial clamping & reach validation', () => {
  assert.equal(landmarkVisualState(0.2, true).releaseHeld, true)
  assert.equal(landmarkVisualState(0.5, false).mode, 'fade')
  assert.equal(evaluatePinchState(0.04, false).triggerAction, true)
  assert.equal(evaluatePinchState(0.05, true).triggerAction, false)
  const c = clampRadialCenter({ x: 5, y: 10 }, 100, 1366, 768)
  assert.ok(c.x >= 148 && c.y >= 148)
  assert.equal(trailLengthForSpeed(1000, false), 0)
  assert.equal(validateReachSweep([{ x: 0.4, tMs: 0 }, { x: 0.5, tMs: 1000 }]).ok, false)
  const good = Array.from({ length: 12 }, (_, i) => ({ x: 0.1 + i * 0.06, tMs: i * 350 }))
  assert.equal(validateReachSweep(good).ok, true)
})

test('264/267/269: frame governor, step algebra fallback & postcondition choreography', () => {
  assert.equal(evaluateFrameBudget({ preset: 'full', osReducedMotion: false, p95FrameMs: 12, hidden: true, onBattery: false }).updateHz, 0)
  const d4 = evaluateFrameBudget({ preset: 'full', osReducedMotion: false, p95FrameMs: 36, hidden: false, onBattery: false })
  assert.equal(d4.tokens.particlesEnabled, false)
  assert.equal(d4.tokens.shadowsEnabled, false)
  assert.equal(d4.updateHz, 30)

  const matches = matchEquationSteps([
    { latexOrText: 'i = C dV/dt', verified: true, note: 'cap' },
    { latexOrText: 'i = 10 μF * 0', verified: true, note: 'dc' },
    { latexOrText: 'guess = 99', verified: false, note: 'unverified' },
  ])
  assert.equal(matches[0].animated, true)
  assert.equal(matches[1].animated, false)

  const choreo = new ActionChoreographer()
  choreo.load([{ id: 's1', targetWindow: 'Calc', label: 'Open Calculator' }])
  choreo.requestLaunch('s1')
  assert.equal(choreo.isWorkflowComplete(), false) // launch request != observed completion!
  choreo.confirmObserved('s1', true)
  assert.equal(choreo.isWorkflowComplete(), true)
})
