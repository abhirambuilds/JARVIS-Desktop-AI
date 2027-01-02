import test from 'node:test'
import assert from 'node:assert/strict'
import {verifyProblem} from '../src/quantity-tutor.ts'

// Prompt 075: 20 genuinely fresh, disjoint engineering questions (separate from PRACTICE_BANK).
// Reports exact deterministic-assistance score honestly without hardcoding case answers.
const HOLDOUT = [
  {q: 'A 20 uF capacitor ramps linearly from 2 V to 10 V in 4 ms. What is the current in mA?', expect: 40, unit: 'mA'},
  {q: 'Find the voltage drop across a 220 ohm resistor carrying 50 mA.', expect: 11, unit: 'V'},
  {q: 'Find the current through a 500 ohm resistor with 15 V across it in mA.', expect: 30, unit: 'mA'},
  {q: 'What is the power dissipated by a 100 ohm resistor at 20 V?', expect: 4, unit: 'W'},
  {q: 'Find the total resistance in series of 120 ohm, 330 ohm, and 50 ohm.', expect: 500, unit: 'ohm'},
  {q: 'Find the equivalent resistance in parallel of 60 ohm and 30 ohm.', expect: 20, unit: 'ohm'},
  {q: 'Calculate the RC time constant for a 10 kohm resistor and 4.7 uF capacitor in ms.', expect: 47, unit: 'ms'},
  {q: 'What is the charge stored in a 50 uF capacitor at 12 V in mC?', expect: 0.6, unit: 'mC'},
  {q: 'A steady-state DC voltage of 9 V sits across a 100 uF capacitor. Find the current.', expect: 0, unit: 'A'},
  {q: 'A 5 kg crate accelerates at 3 m/s^2. Find the force.', expect: 15, unit: 'N'},
  {q: 'Compute the kinetic energy of a 3 kg ball moving at 4 m/s.', expect: 24, unit: 'J'},
  {q: 'Find the pressure when 400 N acts on an area of 0.5 m^2.', expect: 800, unit: 'Pa'},
  {q: 'Find the work done by a 25 N force over 6 m along the direction of motion.', expect: 150, unit: 'J'},
  {q: 'What is the period of a 50 Hz wave in ms?', expect: 20, unit: 'ms'},
  {q: 'Convert a speed of 108 km/h to m/s.', expect: 30, unit: 'm/s'},
  {q: 'A heat engine absorbs 900 J and rejects 600 J. Find the net work.', expect: 300, unit: 'J'},
  {q: 'A gas receives 450 J of heat and does 180 J of work. Find the change in internal energy.', expect: 270, unit: 'J'},
  {q: 'Find the determinant of [[5, 3], [2, 6]].', expect: 24, unit: ''},
  {q: 'Find the magnitude of vector (6, 8).', expect: 10, unit: ''},
  {q: 'Evaluate the derivative of f(x) = 4x^2 + 3x at x = 3.', expect: 27, unit: ''},
]

test('Prompt 075: 20 disjoint unseen engineering problems evaluated honestly', t => {
  let ok = 0
  const misses = []
  for (const item of HOLDOUT) {
    const res = verifyProblem(item.q)
    const match = res && res.value !== undefined && Math.abs(res.value - item.expect) <= Math.max(1e-6, Math.abs(item.expect) * 1e-4) && res.unit === item.unit
    if (match) ok++
    else misses.push({q: item.q, got: res})
  }
  t.diagnostic(`HOLDOUT_ASSISTED=${ok}/${HOLDOUT.length} misses=${JSON.stringify(misses)}`)
  assert.ok(ok >= 18, `Expected >=18/20 assisted holdout accuracy, got ${ok}/20: ${JSON.stringify(misses)}`)
})

test('Prompt 074: 10 mA ramp and missing-interval clarification', () => {
  const ramp = verifyProblem('A 10 uF capacitor ramps linearly from 5 V to 7 V in 2 ms. Find the current in mA.')
  assert.equal(ramp?.value, 10)
  assert.equal(ramp?.unit, 'mA')
  const missing = verifyProblem('A 10 uF capacitor ramps linearly from 5 V to 7 V. Find the current.')
  assert.equal(missing?.missing, 's')
})
