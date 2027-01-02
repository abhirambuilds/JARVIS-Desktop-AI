import test from 'node:test'
import assert from 'node:assert/strict'
import {
  aliasedFrequency,
  bodePoint,
  computeOneSidedSpectrum,
  computeUncertainty,
  inclinePhysics,
  loadExperiment,
  measureProbe,
  parseSpokenCircuit,
  rcCurve,
  sampleSineWave,
  secondOrderStep,
  serializeExperiment,
  solveDcCircuit,
} from '../src/studios/englab/engine.ts'

test('121/122: spoken 9V series circuit solves to 4.5 V and reverses polarity cleanly', () => {
  const parsed = parseSpokenCircuit('Connect a 9 volt source to two 1 kiloohm resistors in series')
  assert.ok(parsed.graph)
  const solved = solveDcCircuit(parsed.graph)
  assert.equal(solved.ok, true)
  assert.ok(Math.abs(measureProbe(solved.nodeVoltages, 'n2', 'gnd') - 4.5) < 1e-6)
  assert.ok(Math.abs(measureProbe(solved.nodeVoltages, 'gnd', 'n2') + 4.5) < 1e-6)
  // Singular floating circuit fails safely
  assert.equal(solveDcCircuit({ground: 'gnd', components: [{id: 'R1', kind: 'resistor', value: 100, nodeA: 'a', nodeB: 'b'}]}).ok, false)
})

test('123/124/125/126: scope 20ms period, RC tau 0.1s / 63.2%, Bode -3.01 dB, 900Hz@1kHz -> 100Hz alias', () => {
  const sc = sampleSineWave(50, 5, 0, 2000, 0.04)
  assert.ok(Math.abs(sc.periodSec - 0.02) < 1e-9)
  assert.equal(sc.aliased, false)
  assert.equal(sampleSineWave(900, 1, 0, 1000, 0.01).aliased, true)

  const rc = rcCurve(1000, 100e-6, 10, true)
  assert.ok(Math.abs(rc.tauSec - 0.1) < 1e-9)
  assert.ok(Math.abs(rc.atOneTau / 10 - 0.63212) < 1e-4)

  const fc = 1 / (2 * Math.PI * 1000 * 100e-6)
  const bp = bodePoint(fc, 1000, 100e-6, 'lowpass')
  assert.ok(Math.abs(bp.magDb - (-3.0103)) < 0.01)

  assert.equal(aliasedFrequency(900, 1000), 100)
  const sig = Array.from({length: 64}, (_, n) => Math.sin((2 * Math.PI * 900 * n) / 1000))
  const spec = computeOneSidedSpectrum(sig, 1000, 'hann')
  assert.ok(Math.abs(spec.peakFreqHz - 93.75) <= 20)
})

test('127/128/129/130: control regimes, frictionless incline g*sin(theta), uncertainty & safe experiment load', () => {
  assert.equal(secondOrderStep(0.5, 4).regime, 'underdamped')
  assert.equal(secondOrderStep(1.0, 4).regime, 'critical')
  assert.equal(secondOrderStep(2.0, 4).regime, 'overdamped')
  assert.equal(secondOrderStep(-0.2, 4).settlingSec, null)

  const inc = inclinePhysics(2, 30, 0, 0, 5)
  assert.ok(Math.abs(inc.accelMs2 - 9.81 * Math.sin(Math.PI / 6)) < 1e-4)
  assert.ok(Math.abs(inc.initialPeJ - inc.finalKeJ) < 1e-6)

  assert.equal(computeUncertainty([10, 10.1, 9.9, 10.2, 9.8], ['V', 'V', 'V', 'V', 'V']).ok, true)
  assert.equal(computeUncertainty([10, 10.1], ['V', 'A']).ok, false)

  const raw = serializeExperiment({version: 1, simulated: true, title: 'RC Test', parameters: {r: 1000}, readings: {tau: 0.1}, notes: ''})
  assert.equal(loadExperiment(raw).ok, true)
  assert.equal(loadExperiment('<script>alert(1)</script>').ok, false)
})
