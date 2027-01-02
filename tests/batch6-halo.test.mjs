import test from 'node:test'
import assert from 'node:assert/strict'
import {deskAction} from '../src/desk-commands.ts'
import {OneEuroFilter2D} from '../src/gesture-engine.ts'

test('Prompt 058: halo tool echo "Air canvas, Air" resolves only in liveCameraSpeech mode', () => {
  assert.equal(deskAction('Air canvas, Air', true), 'gestureInk')
  assert.equal(deskAction('air mouse air', true), 'gestureMouse')
  assert.equal(deskAction('Air canvas, Air', false), undefined)
})

test('Prompt 055: OneEuroFilter2D resets cleanly after tracking loss gap (>350 ms)', () => {
  const f = new OneEuroFilter2D()
  const p1 = f.filter({x: 0.2, y: 0.2}, 100)
  const p2 = f.filter({x: 0.21, y: 0.2}, 116)
  assert.ok(p2.x > p1.x && p2.x < 0.21)
  // After 600 ms dropout, must snap immediately without stale filter drag.
  const p3 = f.filter({x: 0.85, y: 0.75}, 800)
  assert.deepEqual(p3, {x: 0.85, y: 0.75})
})
