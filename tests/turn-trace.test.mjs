import test from 'node:test'
import assert from 'node:assert/strict'
import {TurnTracer} from '../src/telemetry.ts'

test('TurnTracer records full anonymous turn spans without leaking private fields', () => {
  const tracer = new TurnTracer(32)
  const id = tracer.begin('jarvis', 1000, 1260)
  tracer.mark(id, 'recognitionStart', 1265)
  tracer.mark(id, 'recognitionDone', 1320)
  tracer.setMeta(id, {decoder: 'parakeet', cached: true, vadMs: 12.4, decodeMs: 41.2, synthMs: 2.1})
  tracer.mark(id, 'intent', 1325)
  tracer.mark(id, 'dispatch', 1330)
  tracer.mark(id, 'firstUsefulText', 1340)
  tracer.mark(id, 'firstSynthRequest', 1342)
  tracer.mark(id, 'decodedAudio', 1352)
  tracer.mark(id, 'scheduledOutput', 1355)
  // Duplicate first milestone must preserve the earlier timestamp.
  tracer.mark(id, 'firstUsefulText', 1999)
  tracer.mark(id, 'scheduledOutput', 2000)

  const done = tracer.finish(id, 'ok')
  assert.ok(done)
  assert.equal(done.turnId, 't1')
  assert.equal(done.agent, 'jarvis')
  assert.equal(done.decoder, 'parakeet')
  assert.equal(done.cached, true)
  assert.equal(done.skewed, false)
  assert.equal(done.spansMs.tail, 260)
  assert.equal(done.spansMs.recognition, 55)
  assert.equal(done.spansMs.voicedToText, 340)
  assert.equal(done.spansMs.voicedToScheduled, 355)
  assert.equal(done.spansMs.endpointToScheduled, 95)

  // Unknown stage / private strings must never enter trace output.
  const id2 = tracer.begin('my secret prompt text', 100, 300)
  tracer.mark(id2, 'secretTitle', 310)
  tracer.setMeta(id2, {decoder: 'Bearer sk-fake-secret'})
  const sanitized = tracer.finish(id2, 'ok')
  const serialized = JSON.stringify(sanitized)
  assert.equal(sanitized.agent, 'jarvis')
  assert.equal(sanitized.decoder, 'none')
  assert.doesNotMatch(serialized, /secret|sk-fake|prompt|title/i)
})

test('TurnTracer handles missing samples, cancellation, clock skew and concurrent turns', () => {
  const tracer = new TurnTracer(16)
  // Concurrent overlapping turns keep isolated IDs and milestones.
  const a = tracer.begin('friday')
  const b = tracer.begin('jarvis', 2000, 2240)
  tracer.mark(a, 'endpoint', 500)
  tracer.mark(a, 'scheduledOutput', 900)
  tracer.mark(b, 'recognitionStart', 2250)
  const doneA = tracer.finish(a, 'ok')
  const doneB = tracer.finish(b, 'cancelled', 2410)

  assert.equal(doneA.spansMs.tail, undefined)
  assert.equal(doneA.spansMs.voicedToScheduled, 400) // falls back to endpoint when lastVoiced is absent
  assert.equal(doneB.outcome, 'cancelled')
  assert.equal(doneB.spansMs.cancelLatency, 410)
  assert.equal(doneB.spansMs.voicedToScheduled, undefined)

  // Clock skew (negative timestamp, NaN, or backward span) flags skewed=true instead of fake negatives.
  const c = tracer.begin('jarvis', 500, 400)
  tracer.mark(c, 'firstUsefulText', Number.NaN)
  tracer.mark(c, 'scheduledOutput', -12)
  tracer.setMeta(c, {decodeMs: -5})
  const doneC = tracer.finish(c, 'ok')
  assert.equal(doneC.skewed, true)
  assert.equal(doneC.spansMs.tail, undefined)
  assert.equal(doneC.serverMs.decode, undefined)

  // Summary excludes cancelled/error turns from latency percentiles.
  const s = tracer.summary('voicedToScheduled')
  assert.equal(s.count, 1)
  assert.equal(s.medianMs, 400)
  assert.equal(s.p95Ms, 400)
  assert.equal(s.cancelledCount, 1)
  assert.equal(s.skewedCount, 1)
})
