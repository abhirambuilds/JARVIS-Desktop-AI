import test from 'node:test'
import assert from 'node:assert/strict'
import { aim, initialPanels, PanelGrab, snap } from '../src/workspace.ts'
import { fingertip, Grip, homePose, project } from '../src/hand-control.ts'

const W = 1280
const H = 720

const pinch = (x, y) => ({ x, y, pinched: true })
const open = (x, y) => ({ x, y, pinched: false })

test('missing second hand mid-grab cancels the transaction and rolls back cleanly', () => {
  const panels = initialPanels()
  const original = { ...panels.model }
  const grab = new PanelGrab()

  // Arm with open hand, then grab with two hands.
  grab.update(panels, 'model', [open(300, 300), open(500, 300)], W, H, 0)
  grab.update(panels, 'model', [pinch(300, 300), pinch(500, 300)], W, H, 40)
  grab.update(panels, 'model', [pinch(280, 300), pinch(580, 320)], W, H, 80)
  assert.equal(grab.active, 'model')
  assert.notEqual(panels.model.size, original.size)

  // Drop the second hand -> MUST cancel transaction and roll back to original pose.
  grab.update(panels, 'model', [pinch(280, 300)], W, H, 120)
  assert.equal(grab.active, undefined)
  assert.deepEqual(panels.model, original)
})

test('long frame gap (>280 ms) cancels active grab and restores original panel pose', () => {
  const panels = initialPanels()
  const original = { ...panels.study }
  const grab = new PanelGrab()

  grab.update(panels, 'study', [open(260, 310)], W, H, 100)
  grab.update(panels, 'study', [pinch(260, 310)], W, H, 140)
  grab.update(panels, 'study', [pinch(400, 340)], W, H, 180)
  assert.equal(grab.active, 'study')
  assert.notEqual(panels.study.x, original.x)

  // Simulate frame stall / occlusion gap of 310 ms (> 280 ms limit).
  grab.update(panels, 'study', [pinch(420, 350)], W, H, 490)
  assert.equal(grab.active, undefined)
  assert.deepEqual(panels.study, original)

  // Exact boundary (280 ms gap) stays alive.
  grab.update(panels, 'study', [open(260, 310)], W, H, 600)
  grab.update(panels, 'study', [pinch(260, 310)], W, H, 640)
  grab.update(panels, 'study', [pinch(320, 310)], W, H, 680)
  grab.update(panels, 'study', [pinch(340, 310)], W, H, 960)
  assert.equal(grab.active, 'study')
})

test('accidental pinch near dock / without prior open hand / on locked panel cannot grab', () => {
  const panels = initialPanels()
  const originalEntity = { ...panels.entity }
  const grab = new PanelGrab()

  // Entering already pinched (e.g., reaching up near the dock) must NOT grab.
  grab.update(panels, 'entity', [pinch(640, 620)], W, H, 0)
  assert.equal(grab.active, undefined)
  assert.deepEqual(panels.entity, originalEntity)

  // Arm with open hand, then pinch empty space (target=null) near dock -> ignored.
  grab.update(panels, null, [open(640, 620)], W, H, 40)
  grab.update(panels, null, [pinch(640, 620)], W, H, 80)
  assert.equal(grab.active, undefined)

  // Re-arm and try grabbing a locked panel -> ignored.
  panels.study.locked = true
  const lockedPose = { ...panels.study }
  grab.update(panels, 'study', [open(260, 310)], W, H, 120)
  grab.update(panels, 'study', [pinch(260, 310)], W, H, 160)
  grab.update(panels, 'study', [pinch(400, 340)], W, H, 200)
  assert.equal(grab.active, undefined)
  assert.deepEqual(panels.study, lockedPose)

  // If second hand pinches while primary hand[0] is NOT pinched, acquisition must not start.
  panels.study.locked = false
  grab.update(panels, 'study', [open(260, 310), open(500, 310)], W, H, 240)
  grab.update(panels, 'study', [open(260, 310), pinch(500, 310)], W, H, 280)
  assert.equal(grab.active, undefined)
})

test('changing hand order during a two-hand pinch preserves rotation', () => {
  // Grip in hand-control.ts sorts pinched points by x -> immune to hand-array index swaps.
  const grip = new Grip()
  const pose = homePose()
  grip.update(pose, [pinch(300, 300), pinch(500, 300)], W, H)
  grip.update(pose, [pinch(500, 300), pinch(300, 300)], W, H)
  assert.ok(Math.abs(pose.angle) < 1e-6, `Grip should resist index swap, got angle=${pose.angle}`)

  // PanelGrab tracks an undirected axis so an index swap preserves the angle.
  const panels = initialPanels()
  const grab = new PanelGrab()
  grab.update(panels, 'model', [open(300, 300), open(500, 300)], W, H, 0)
  grab.update(panels, 'model', [pinch(300, 300), pinch(500, 300)], W, H, 40)
  grab.update(panels, 'model', [pinch(500, 300), pinch(300, 300)], W, H, 80)
  assert.ok(Math.abs(panels.model.angle) < 1e-6)
  grab.update(panels, 'model', [pinch(500, 380), pinch(300, 300)], W, H, 120)
  assert.ok(Math.abs(panels.model.angle - Math.atan2(80, 200)) < 1e-6)

  // Extremely close two-hand pinch (<26 px span) safely cancels instead of NaN/exploding scale.
  const panels2 = initialPanels()
  const orig2 = { ...panels2.entity }
  const grab2 = new PanelGrab()
  grab2.update(panels2, 'entity', [open(400, 300), open(520, 300)], W, H, 0)
  grab2.update(panels2, 'entity', [pinch(400, 300), pinch(520, 300)], W, H, 40)
  grab2.update(panels2, 'entity', [pinch(450, 300), pinch(465, 300)], W, H, 80)
  assert.equal(grab2.active, undefined)
  assert.deepEqual(panels2.entity, orig2)
})

test('release near snap boundaries and aim/projection edge bounds', () => {
  // Exact snap tolerance in workspace.ts is < 0.045 around lanes [0.23, 0.5, 0.77] and y=0.44.
  const insideLeft = { x: 0.23 + 0.044, y: 0.44 - 0.044, size: 1, angle: 0, locked: false }
  snap(insideLeft)
  assert.equal(insideLeft.x, 0.23)
  assert.equal(insideLeft.y, 0.44)

  const outsideLeft = { x: 0.23 + 0.046, y: 0.44 + 0.046, size: 1, angle: 0, locked: false }
  snap(outsideLeft)
  assert.ok(Math.abs(outsideLeft.x - 0.276) < 1e-6)
  assert.ok(Math.abs(outsideLeft.y - 0.486) < 1e-6)

  const insideCenter = { x: 0.5 - 0.044, y: 0.44, size: 1, angle: 0, locked: false }
  snap(insideCenter)
  assert.equal(insideCenter.x, 0.5)

  const insideRight = { x: 0.77 + 0.044, y: 0.44, size: 1, angle: 0, locked: false }
  snap(insideRight)
  assert.equal(insideRight.x, 0.77)

  const locked = { x: 0.25, y: 0.45, size: 1, angle: 0, locked: true }
  snap(locked)
  assert.equal(locked.x, 0.25)
  assert.equal(locked.y, 0.45)

  // aim() clamps out-of-frame reach coordinates safely to [0, w] x [0, h].
  const clamped = aim({ x: 1200, y: 900 }, 'left', 1.8, W, H)
  assert.ok(clamped.x <= W && clamped.y <= H && clamped.x >= 0 && clamped.y >= 0)

  // fingertip() hysteresis avoids chatter between 0.36 and 0.55 palm span.
  const hand = Array.from({ length: 21 }, (_, i) => ({ x: i === 5 ? 0 : i === 17 ? 1 : 0, y: 0 }))
  hand[4] = { x: 0.42, y: 0 }
  hand[8] = { x: 0, y: 0 }
  assert.equal(fingertip(hand, false).pinched, false)
  assert.equal(fingertip(hand, true).pinched, true)

  // Mirrored cover-fit projection matches center symmetry.
  const c = project({ x: 0.5, y: 0.5 }, W, H, 1280, 720)
  assert.deepEqual(c, { x: W / 2, y: H / 2 })
})
