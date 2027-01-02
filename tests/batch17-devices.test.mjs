import test from 'node:test'
import assert from 'node:assert/strict'
import {
  acceptRemoteCommand,
  computeEnergyKwh,
  decodeReadingQrPayload,
  encodeReadingQrPayload,
  NoiseAlertGate,
  prepareCopyPickup,
  validateLightScene,
} from '../src/studios/devices/engine.ts'

test('163/164/165/168/169/170: QR check, remote gate, copy block, lights-only, 0.2 kWh & hysteresis', () => {
  const enc = encodeReadingQrPayload({docId: 'machines-l4', page: 5, ratio: 0.5})
  assert.equal(enc.ok, true)
  assert.equal(decodeReadingQrPayload(enc.payload, 'machines-l4').data.page, 5)
  assert.equal(decodeReadingQrPayload(enc.payload, 'other').ok, false)
  assert.equal(encodeReadingQrPayload({docId: 'secret-token', page: 1, ratio: 0}).ok, false)

  assert.equal(acceptRemoteCommand(true, false, 's1', {sessionId: 's1', cmd: 'next'}).accepted, true)
  assert.equal(acceptRemoteCommand(true, false, 's1', {sessionId: 's1', cmd: 'rm -rf'}).accepted, false)
  assert.equal(acceptRemoteCommand(true, true, 's1', {sessionId: 's1', cmd: 'next'}).accepted, false)

  assert.equal(prepareCopyPickup('my password is 123').ok, false)
  assert.equal(validateLightScene([{id: 'light.desk', domain: 'light'}, {id: 'lock.door', domain: 'lock'}]).ok, false)
  assert.equal(computeEnergyKwh([{tHours: 0, powerW: 100}, {tHours: 2, powerW: 100}]).kWh, 0.2)

  const gate = new NoiseAlertGate()
  assert.equal(gate.evaluate(75, 10, {highDb: 70, lowDb: 55, cooldownSec: 60, quietHours: true}), false)
  assert.equal(gate.evaluate(75, 10, {highDb: 70, lowDb: 55, cooldownSec: 60, quietHours: false}), true)
  assert.equal(gate.evaluate(75, 20, {highDb: 70, lowDb: 55, cooldownSec: 60, quietHours: false}), false) // latched
})
