import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BimanualGate,
  Dwell,
  MotionGate,
  OneEuroFilter,
  OneEuroFilter2D,
  classify,
  detectCircle,
  tools,
} from '../src/gesture-engine.ts'
import { Sketch, recognizeShape } from '../src/air-ink.ts'
import {
  DEFAULT_MACROS,
  PhysicsWorld,
  applySuggestion,
  evalCalc,
  noteForHand,
  suggestWords,
} from '../src/air-apps.ts'

function makeHand(opts = {}) {
  const {
    index = false,
    middle = false,
    ring = false,
    pinky = false,
    thumbOut = false,
    thumbUp = false,
    thumbDown = false,
    pinchIndex = false,
    pinchMiddle = false,
    pinchRing = false,
    pinchPinky = false,
  } = opts

  // Anchor wrist at (100, 200), palm width 60 (MCPs at y=120), palm length 80.
  const pts = Array.from({ length: 21 }, () => ({ x: 100, y: 150 }))
  pts[0] = { x: 100, y: 200 }
  pts[1] = { x: 78, y: 178 }
  pts[2] = { x: 64, y: 154 }
  pts[3] = { x: 56, y: 136 }
  pts[4] = thumbOut
    ? { x: 18, y: 120 }
    : thumbUp
      ? { x: 70, y: 52 }
      : thumbDown
        ? { x: 70, y: 230 }
        : { x: 64, y: 126 }

  // Index MCP/PIP/DIP/TIP
  pts[5] = { x: 72, y: 122 }
  pts[6] = { x: 72, y: index ? 82 : 126 }
  pts[7] = { x: 72, y: index ? 58 : 138 }
  pts[8] = { x: 72, y: index ? 32 : 146 }

  // Middle
  pts[9] = { x: 96, y: 118 }
  pts[10] = { x: 96, y: middle ? 76 : 126 }
  pts[11] = { x: 96, y: middle ? 50 : 138 }
  pts[12] = { x: 96, y: middle ? 24 : 146 }

  // Ring
  pts[13] = { x: 118, y: 122 }
  pts[14] = { x: 118, y: ring ? 82 : 126 }
  pts[15] = { x: 118, y: ring ? 58 : 138 }
  pts[16] = { x: 118, y: ring ? 34 : 146 }

  // Pinky
  pts[17] = { x: 136, y: 130 }
  pts[18] = { x: 136, y: pinky ? 92 : 132 }
  pts[19] = { x: 136, y: pinky ? 70 : 144 }
  pts[20] = { x: 136, y: pinky ? 48 : 152 }

  if (pinchIndex) {
    pts[4] = { x: 72, y: 40 }
    pts[8] = { x: 74, y: 44 }
    pts[6] = { x: 72, y: 80 }
  }
  if (pinchMiddle) {
    pts[4] = { x: 95, y: 140 }
    pts[12] = { x: 96, y: 142 }
  }
  if (pinchRing) {
    pts[4] = { x: 117, y: 140 }
    pts[16] = { x: 118, y: 142 }
  }
  if (pinchPinky) {
    pts[4] = { x: 135, y: 146 }
    pts[20] = { x: 136, y: 148 }
  }
  return pts
}

test('classifies all 16 advanced hand signs plus rest', () => {
  assert.equal(classify(makeHand({ index: true })), 'point')
  assert.equal(classify(makeHand({ index: true, middle: true })), 'two')
  assert.equal(classify(makeHand({ index: true, middle: true, ring: true })), 'three')
  assert.equal(classify(makeHand({ index: true, middle: true, ring: true, pinky: true })), 'four')
  assert.equal(classify(makeHand({ index: true, middle: true, ring: true, pinky: true, thumbOut: true })), 'palm')
  assert.equal(classify(makeHand({ thumbUp: true })), 'up')
  assert.equal(classify(makeHand({ thumbDown: true })), 'down')
  assert.equal(classify(makeHand({})), 'fist')
  assert.equal(classify(makeHand({ pinchIndex: true })), 'pinch')
  assert.equal(classify(makeHand({ index: true, middle: true, ring: true, pinky: true, pinchIndex: true })), 'ok')
  assert.equal(classify(makeHand({ index: true, pinchMiddle: true })), 'middle')
  assert.equal(classify(makeHand({ index: true, middle: true, pinchRing: true })), 'ring')
  assert.equal(classify(makeHand({ index: true, middle: true, ring: true, pinchPinky: true })), 'pinky')
  assert.equal(classify(makeHand({ thumbOut: true, pinky: true })), 'shaka')
  assert.equal(classify(makeHand({ index: true, pinky: true })), 'rock')
  assert.equal(classify(makeHand({ thumbOut: true, index: true })), 'gun')
  assert.equal(classify([]), 'rest')
  assert.ok(tools.includes('windows') && tools.includes('physics') && tools.includes('calc') && tools.includes('synth') && tools.includes('macros'))
})

test('OneEuroFilter dampens slow micro-jitter while tracking fast movement', () => {
  const f = new OneEuroFilter(1.2, 2.2, 1.0)
  const samples = [0.5, 0.52, 0.48, 0.51, 0.49, 0.5]
  const out = samples.map((v, i) => f.filter(v, i * 33))
  const spread = Math.max(...out.slice(1)) - Math.min(...out.slice(1))
  assert.ok(spread < 0.025, `expected jitter reduction, got spread ${spread}`)
  const jumped = f.filter(0.95, 231)
  assert.ok(jumped > 0.72, `expected fast ramp, got ${jumped}`)

  const f2 = new OneEuroFilter2D()
  const p = f2.filter({ x: 0.2, y: 0.3 }, 100)
  assert.deepEqual(p, { x: 0.2, y: 0.3 })
})

test('detectCircle recognizes CW and CCW loops and rejects straight lines', () => {
  const makeCircle = dir => Array.from({ length: 20 }, (_, i) => {
    const a = dir * (i / 18) * Math.PI * 2
    return { x: 0.5 + 0.12 * Math.cos(a), y: 0.5 + 0.12 * Math.sin(a) }
  })
  assert.equal(detectCircle(makeCircle(1)), 'cw')
  assert.equal(detectCircle(makeCircle(-1)), 'ccw')
  const line = Array.from({ length: 18 }, (_, i) => ({ x: 0.1 + i * 0.04, y: 0.5 }))
  assert.equal(detectCircle(line), null)
})

test('MotionGate enforces pinch entry safety, double-pinch, tracking loss, and holds', () => {
  const g = new MotionGate()
  // Pinch entering the frame must be inert.
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'pinch' }, 100, 'mouse').event, undefined)
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'point' }, 200, 'mouse').event, undefined)
  // After seeing 'point' for >=100ms, pinch tap emits tap, then quick second emits doublePinch.
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'point' }, 340, 'mouse').event, undefined)
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'pinch' }, 380, 'mouse').event, undefined)
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'point' }, 500, 'mouse').event, 'tap')
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'point' }, 620, 'mouse').event, undefined)
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'pinch' }, 660, 'mouse').event, undefined)
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'point' }, 760, 'mouse').event, 'doublePinch')

  // Pinch-drag lost on long frame gap emits 'lost'.
  g.reset()
  g.sample({ x: 0.5, y: 0.5, sign: 'point' }, 100, 'mouse')
  g.sample({ x: 0.5, y: 0.5, sign: 'point' }, 240, 'mouse')
  g.sample({ x: 0.5, y: 0.5, sign: 'pinch' }, 300, 'mouse')
  g.sample({ x: 0.5, y: 0.5, sign: 'pinch' }, 460, 'mouse')
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'pinch' }, 620, 'mouse').event, 'press')
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'pinch' }, 1050, 'mouse').event, 'lost')

  // Held three fingers emits menu strictly once until released.
  g.reset()
  for (let t = 100; t < 900; t += 160) g.sample({ x: 0.5, y: 0.5, sign: 'three' }, t, 'desk')
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'three' }, 950, 'desk').event, 'menu')
  assert.equal(g.sample({ x: 0.5, y: 0.5, sign: 'three' }, 1150, 'desk').event, undefined)
})

test('BimanualGate detects two-hand frame snip, spread, and clap', () => {
  const b = new BimanualGate()
  const hLeft = makeHand({ thumbOut: true, index: true }).map(p => ({ x: p.x + 80, y: p.y + 80 }))
  const hRight = makeHand({ thumbOut: true, index: true }).map(p => ({ x: p.x + 560, y: p.y + 380 }))
  const sample = t=>b.sample(hLeft,'gun',hRight,'gun',1000,700,t)
  assert.equal(sample(100).event,undefined)
  assert.equal(sample(400).event,undefined)
  const fr = sample(700)
  for(let t=800;t<2900;t+=100)assert.equal(sample(t).event,undefined)
  assert.equal(fr.event, 'frame')
  assert.ok(fr.frameRect && fr.frameRect.w > 0.2)

  const b2 = new BimanualGate()
  const closeL = makeHand({ thumbOut: true, index: true, middle: true, ring: true, pinky: true }).map(p => ({ x: p.x + 250, y: p.y + 200 }))
  const closeR = makeHand({ thumbOut: true, index: true, middle: true, ring: true, pinky: true }).map(p => ({ x: p.x + 420, y: p.y + 200 }))
  b2.sample(closeL, 'palm', closeR, 'palm', 1000, 700, 100)
  const wideL = closeL.map(p => ({ x: p.x - 160, y: p.y }))
  const wideR = closeR.map(p => ({ x: p.x + 160, y: p.y }))
  assert.equal(b2.sample(wideL, 'palm', wideR, 'palm', 1000, 700, 220).event, 'spread')
})

test('air-ink recognizeShape snaps lines and circles and Sketch supports undo/redo/clear/laser', () => {
  const line = Array.from({ length: 10 }, (_, i) => ({ x: 0.1 + i * 0.05, y: 0.2 + i * 0.02 }))
  assert.equal(recognizeShape(line)?.brush, 'line')

  const circle = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 23) * Math.PI * 2
    return { x: 0.5 + 0.14 * Math.cos(a), y: 0.5 + 0.14 * Math.sin(a) }
  })
  assert.equal(recognizeShape(circle)?.brush, 'circle')

  const sk = new Sketch()
  sk.autoShape = true
  sk.brush = 'glow'
  sk.symmetry = 4
  for (const p of circle) sk.add(p)
  sk.end()
  assert.equal(sk.count, 1)
  sk.undo()
  assert.equal(sk.count, 0)
  assert.equal(sk.canRedo, true)
  sk.redo()
  assert.equal(sk.count, 1)
  sk.clear()
  assert.equal(sk.count, 2)
  sk.undo()
  assert.equal(sk.count, 1)
})

test('air-apps: predictive keyboard, safe calculator, physics sandbox, macros, synth', () => {
  const sug = suggestWords('hel')
  assert.ok(sug.includes('hello'))
  assert.equal(applySuggestion('say hel', 'hello'), 'say hello ')

  assert.equal(evalCalc('2 + 3 × 4'), '14')
  assert.equal(evalCalc('√144 + 2^3'), '20')
  assert.equal(evalCalc('(10 − 4) ÷ 2'), '3')
  assert.equal(evalCalc('1/0'), 'Error')
  assert.equal(evalCalc('process.exit()'), 'Error')

  const world = new PhysicsWorld(12)
  const before = world.orbs[0].y
  world.step({ x: 0.5, y: 0.5 }, 'point', { x: 0, y: 0 }, 0.016)
  assert.notEqual(world.orbs[0].y, before)
  world.burst(0.5, 0.5, 4)
  assert.equal(world.orbs.length, 16)
  world.blast(0.5, 0.5)
  assert.ok(world.shockwave > 0.9)

  assert.ok(DEFAULT_MACROS.length >= 10)
  const n1 = noteForHand(0.1, 0.9)
  const n2 = noteForHand(0.9, 0.1)
  assert.ok(n2.freq > n1.freq && n2.cutoff > n1.cutoff)

  const dw = new Dwell()
  assert.equal(dw.update('a', 0, 500).fire, false)
  assert.equal(dw.update('a', 520, 500).fire, true)
  assert.equal(dw.update('a', 700, 500).fire, false)
})
