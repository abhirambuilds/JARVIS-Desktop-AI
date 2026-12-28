import test from 'node:test'
import assert from 'node:assert/strict'
import {studyWarnings} from '../src/study-checks.ts'

test('ordinary prose passes with no warnings', () => {
  assert.deepEqual(studyWarnings('Today is a bright morning and I finished reading chapter four.', ''), [])
  assert.deepEqual(studyWarnings('Remember to submit the laboratory report before Friday afternoon.', ''), [])
  assert.deepEqual(studyWarnings("Ohm's law relates voltage, current, and resistance in a linear circuit.", ''), [])
  assert.deepEqual(studyWarnings('We will draw a diagram tomorrow during class discussion.', ''), [])
})

test('detects suspicious OCR signs and dropped minus exponents', () => {
  const w1 = studyWarnings('q(t) = Q * (1 — e^(t / tau))', 'Charging capacitor curve')
  assert.ok(w1.some(w => /dash|minus/i.test(w)), `expected dash warning, got ${JSON.stringify(w1)}`)
  assert.ok(w1.some(w => /negative|exponent/i.test(w)), `expected exponent sign warning, got ${JSON.stringify(w1)}`)

  const w2 = studyWarnings('v(t) = 10 * e^(+t / RC)', '')
  assert.ok(w2.some(w => /negative|exponent/i.test(w)), `expected positive exponent warning, got ${JSON.stringify(w2)}`)

  const clean = studyWarnings('v(t) = 10 * e^(-t / RC)', 'RC decay with R = 1 kOhm, C = 10 uF')
  assert.equal(clean.some(w => /dash|negative|exponent/i.test(w)), false)
})

test('detects similar OCR glyphs generically without hardcoding scenes', () => {
  const zeroO = studyWarnings('i(t) = VO * e^(-t / R)', '')
  assert.ok(zeroO.some(w => /V₀|zero|VO/i.test(w)), JSON.stringify(zeroO))

  const trigZero = studyWarnings('M = L * F * sin(0)', '')
  assert.ok(trigZero.some(w => /θ|theta|trig/i.test(w)), JSON.stringify(trigZero))

  const omegaO = studyWarnings('Z = 220 O, V = 5 V', '')
  assert.ok(omegaO.some(w => /Ω|ohm/i.test(omegaO)), JSON.stringify(omegaO))

  const indOne = studyWarnings('X_L = 2 * pi * f * 1', 'f = 50 Hz')
  assert.ok(indOne.some(w => /inductance L/i.test(w)), JSON.stringify(indOne))

  const rhoP = studyWarnings('R = p * L / A', 'Aluminum conductor')
  assert.ok(rhoP.some(w => /resistivity|ρ/i.test(w)), JSON.stringify(rhoP))

  const micro = studyWarnings('C = 22 uF, I = 8 mA', 'Check SI prefixes')
  assert.ok(micro.some(w => /micro|μ/i.test(w)), JSON.stringify(micro))
  const microResolved = studyWarnings('C = 22 uF, I = 8 mA', 'Using microfarads (10^-6 F)')
  assert.equal(microResolved.some(w => /micro|μ/i.test(w)), false)
})

test('detects lost superscripts in math and units', () => {
  const poly = studyWarnings('g(x) = 4x2 - x + 7', 'Find derivative')
  assert.ok(poly.some(w => /superscript|4x\^2/i.test(w)), JSON.stringify(poly))

  const area = studyWarnings('Cross-section A = 5 mm2', '')
  assert.ok(area.some(w => /mm\^2|superscript/i.test(w)), JSON.stringify(area))

  const labeled = studyWarnings('Transformer T2 has copper loss 120 W and core loss 80 W.', '')
  assert.equal(labeled.some(w => /superscript/i.test(w)), false)
})

test('flags missing or ambiguous units on physical assignments', () => {
  const missing = studyWarnings('R_load = 330, V = 9 V', '')
  assert.ok(missing.some(w => /unit/i.test(w) && /R_load = 330/.test(w)), JSON.stringify(missing))

  const missingInCtx = studyWarnings('R_th = 150 O, V_th = 12 V', 'Load resistor R_L = 150')
  assert.ok(missingInCtx.some(w => /R_L = 150/.test(missingInCtx.join(' '))), JSON.stringify(missingInCtx))

  const complete = studyWarnings('I = 4.5 mA, R = 2.2 kOhm. Find V.', '')
  assert.equal(complete.some(w => /What unit applies/i.test(w)), false)
})

test('flags missing diagram details and clears when context describes structure', () => {
  const blank = studyWarnings('[Schematic cropped — no readable text]', '')
  assert.ok(blank.some(w => /components|connected/i.test(w)), JSON.stringify(blank))

  const describedOpAmp = studyWarnings(
    'Find closed-loop gain V_out / V_in',
    'Ideal op-amp, input through R_in to inverting terminal, feedback R_f to V_out, non-inverting terminal grounded.',
  )
  assert.equal(describedOpAmp.some(w => /connected/i.test(w)), false)

  const bode = studyWarnings('Slope = -20 dB/dec', 'Corner frequency cropped off')
  assert.ok(bode.some(w => /axis|corner frequency/i.test(w)), JSON.stringify(bode))

  const incline = studyWarnings('Block m = 5 kg on 30 deg incline. Find acceleration.', 'Kinetic friction noted')
  assert.ok(incline.some(w => /moving|frictionless/i.test(w)), JSON.stringify(incline))
  const inclineResolved = studyWarnings('Block m = 5 kg on 30 deg incline. Find acceleration.', 'Block is sliding down the incline.')
  assert.equal(inclineResolved.some(w => /moving|frictionless/i.test(w)), false)

  const beamMissing = studyWarnings('Calculate reaction at support A on simply supported beam', 'L = 6 m, P = 12 kN')
  assert.ok(beamMissing.some(w => /load located|distance/i.test(w)), JSON.stringify(beamMissing))
  const beamResolved = studyWarnings('Calculate reaction at support A on simply supported beam', 'P placed 2 m from support A')
  assert.equal(beamResolved.some(w => /load located|distance/i.test(w)), false)

  const gate = studyWarnings('Y = (A + B) -> gate -> output', 'Uncertain tiny inversion bubble at output')
  assert.ok(gate.some(w => /inversion bubble/i.test(w)), JSON.stringify(gate))
})

test('flags partial or truncated selections and unanchored bare formulas', () => {
  const truncated = studyWarnings('...therefore the voltage across the resistor equals', '')
  assert.ok(truncated.some(w => /incomplete|cut off/i.test(w)), JSON.stringify(truncated))

  const empty = studyWarnings('   ', '')
  assert.ok(empty.some(w => /No text was captured/i.test(w)), JSON.stringify(empty))

  const bare = studyWarnings('V = I * R', '')
  assert.ok(bare.some(w => /slide|branch|values/i.test(w)), JSON.stringify(bare))

  const anchored = studyWarnings('V = I * R', 'Slide 3: Branch A has R = 10 ohm, I = 2 A.')
  assert.equal(anchored.some(w => /slide|branch|values/i.test(w)), false)
})

test('never mutates inputs and returns deduplicated warnings', () => {
  const text = 'q(t) = Q * (1 — e^(t / tau))'
  const context = 'R_L = 100 and R_L = 100'
  const tCopy = text
  const cCopy = context
  const result = studyWarnings(text, context)
  assert.equal(text, tCopy)
  assert.equal(context, cCopy)
  assert.equal(new Set(result).size, result.length)
})
