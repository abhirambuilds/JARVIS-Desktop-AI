import test from 'node:test'
import assert from 'node:assert/strict'
import {aim, initialPanels, PanelGrab, snap} from '../src/workspace.ts'
import {fingertip, project} from '../src/hand-control.ts'

const W = 1280
const H = 720
const pinch = (x, y) => ({x, y, pinched: true})
const open = (x, y) => ({x, y, pinched: false})

test('55 varied synthetic Phase 07 gesture sequences (drops, guards, rotations, rollbacks)', t => {
  let sequences = 0
  let intendedDropsOk = 0
  let intendedDropsTotal = 0
  let unintendedActivations = 0
  let rollbacksOk = 0
  let rollbacksTotal = 0
  let maxSwapAngleErr = 0

  // 1–18: Intended single-hand drops onto Left (0.23), Center (0.50), Right (0.77) lanes & midline (0.44)
  for (const panel of ['entity', 'study', 'model']) {
    for (const [laneX, jitter] of [[0.23, -0.03], [0.23, 0.03], [0.50, -0.02], [0.50, 0.02], [0.77, -0.03], [0.77, 0.03]]) {
      sequences++
      intendedDropsTotal++
      const state = initialPanels()
      const grab = new PanelGrab()
      const startX = state[panel].x * W
      const startY = state[panel].y * H
      const targetX = (laneX + jitter) * W
      const targetY = (0.44 + (jitter > 0 ? 0.02 : -0.02)) * H
      grab.update(state, panel, [open(startX, startY)], W, H, 0)
      grab.update(state, panel, [pinch(startX, startY)], W, H, 40)
      grab.update(state, panel, [pinch(targetX, targetY)], W, H, 80)
      grab.update(state, panel, [open(targetX, targetY)], W, H, 120)
      if (!grab.active && Math.abs(state[panel].x - laneX) < 1e-6 && Math.abs(state[panel].y - 0.44) < 1e-6) {
        intendedDropsOk++
      }
    }
  }

  // 19–28: Unintended activation guards (already pinched, locked panel, dock/empty target, non-primary 2nd hand)
  for (let i = 0; i < 10; i++) {
    sequences++
    const state = initialPanels()
    const grab = new PanelGrab()
    let before = JSON.stringify(state)
    if (i < 3) {
      // Entering frame already pinched
      grab.update(state, 'entity', [pinch(500 + i * 20, 300)], W, H, 0)
    } else if (i < 6) {
      // Locked panel grab attempt
      const p = ['entity', 'study', 'model'][i - 3]
      state[p].locked = true
      before = JSON.stringify(state)
      grab.update(state, p, [open(400, 300)], W, H, 0)
      grab.update(state, p, [pinch(400, 300)], W, H, 40)
      grab.update(state, p, [pinch(600, 360)], W, H, 80)
    } else if (i < 8) {
      // Pinch near dock (target = null)
      grab.update(state, null, [open(640, 650)], W, H, 0)
      grab.update(state, null, [pinch(640, 650)], W, H, 40)
    } else {
      // Only non-primary hand[1] pinched
      grab.update(state, 'study', [open(300, 300), open(500, 300)], W, H, 0)
      grab.update(state, 'study', [open(300, 300), pinch(500, 300)], W, H, 40)
    }
    if (grab.active || JSON.stringify(state) !== before) {
      unintendedActivations++
    }
  }

  // 29–38: Two-hand crossed/swapped hand-order rotation stability
  for (let i = 0; i < 10; i++) {
    sequences++
    const state = initialPanels()
    const grab = new PanelGrab()
    const dx = 120 + i * 10
    const dy = (i - 5) * 8
    grab.update(state, 'model', [open(400, 300), open(400 + dx, 300 + dy)], W, H, 0)
    grab.update(state, 'model', [pinch(400, 300), pinch(400 + dx, 300 + dy)], W, H, 40)
    // Swap hand order without moving either hand
    grab.update(state, 'model', [pinch(400 + dx, 300 + dy), pinch(400, 300)], W, H, 80)
    maxSwapAngleErr = Math.max(maxSwapAngleErr, Math.abs(state.model.angle))
    assert.ok(Math.abs(state.model.angle) < 1e-6, `swap ${i} drifted angle=${state.model.angle}`)
    // Release visibly
    grab.update(state, 'model', [open(400 + dx, 300 + dy), open(400, 300)], W, H, 120)
  }

  // 39–48: Rollbacks on dropped hand, frame gap > 280 ms, close span < 26 px, lock-mid-drag, cancel()
  for (let i = 0; i < 10; i++) {
    sequences++
    rollbacksTotal++
    const state = initialPanels()
    const orig = {...state.study}
    const grab = new PanelGrab()
    if (i < 3) {
      // Frame gap > 280 ms
      grab.update(state, 'study', [open(300, 300)], W, H, 0)
      grab.update(state, 'study', [pinch(300, 300)], W, H, 40)
      grab.update(state, 'study', [pinch(500, 320)], W, H, 80)
      grab.update(state, 'study', [pinch(520, 330)], W, H, 400 + i * 50)
    } else if (i < 6) {
      // Drop 2nd hand during 2-hand resize
      grab.update(state, 'study', [open(280, 300), open(480, 300)], W, H, 0)
      grab.update(state, 'study', [pinch(280, 300), pinch(480, 300)], W, H, 40)
      grab.update(state, 'study', [pinch(260, 300), pinch(520, 340)], W, H, 80)
      grab.update(state, 'study', [pinch(260, 300)], W, H, 120)
    } else if (i < 8) {
      // Pinch span collapses < 26 px
      grab.update(state, 'study', [open(300, 300), open(460, 300)], W, H, 0)
      grab.update(state, 'study', [pinch(300, 300), pinch(460, 300)], W, H, 40)
      grab.update(state, 'study', [pinch(380, 300), pinch(390, 300)], W, H, 80)
    } else {
      // Locked mid-drag or explicit cancel()
      grab.update(state, 'study', [open(300, 300)], W, H, 0)
      grab.update(state, 'study', [pinch(300, 300)], W, H, 40)
      grab.update(state, 'study', [pinch(550, 340)], W, H, 80)
      if (i === 8) {
        state.study.locked = true
        grab.update(state, 'study', [pinch(560, 340)], W, H, 120)
      } else {
        grab.cancel(state)
      }
    }
    if (!grab.active && state.study.x === orig.x && state.study.y === orig.y && state.study.size === orig.size) {
      rollbacksOk++
    }
  }

  // 49–55: Handedness reach calibration, mirrored cover projection, pinch hysteresis, snap boundary
  for (const [side, reach, x] of [
    ['left', 1.0, 200], ['left', 1.6, 120], ['right', 1.0, 900],
    ['right', 1.85, 1250], ['left', 1.4, -100], ['right', 1.4, 2000], ['right', 1.2, 640],
  ]) {
    sequences++
    const mapped = aim({x, y: 360}, side, reach, W, H)
    assert.ok(mapped.x >= 0 && mapped.x <= W && mapped.y >= 0 && mapped.y <= H)
    const proj = project({x: 0.2, y: 0.5}, W, H, 1280, 720)
    assert.ok(proj.x > W / 2) // mirrored selfie orientation
    const hand = Array.from({length: 21}, (_, idx) => ({x: idx === 5 ? 0 : idx === 17 ? 1 : 0, y: 0}))
    hand[4] = {x: 0.45, y: 0}
    assert.equal(fingertip(hand, false).pinched, false)
    assert.equal(fingertip(hand, true).pinched, true)
    const p = {x: 0.52, y: 0.46, size: 1, angle: 0, locked: false}
    snap(p)
    assert.equal(p.x, 0.5)
    assert.equal(p.y, 0.44)
  }

  assert.ok(sequences >= 50, `expected >= 50 sequences, got ${sequences}`)
  assert.equal(intendedDropsOk, intendedDropsTotal)
  assert.equal(unintendedActivations, 0)
  assert.equal(rollbacksOk, rollbacksTotal)
  assert.ok(maxSwapAngleErr < 1e-6)
  t.diagnostic(`GESTURE_SEQ=${sequences} DROPS=${intendedDropsOk}/${intendedDropsTotal} UNINTENDED=${unintendedActivations} ROLLBACKS=${rollbacksOk}/${rollbacksTotal} MAX_SWAP_ERR=${maxSwapAngleErr}`)
})
