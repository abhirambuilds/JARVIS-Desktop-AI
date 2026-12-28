import test from 'node:test'
import assert from 'node:assert/strict'
import { ApprovalEngine } from '../src/approval.ts'

function makeClock(start = 1000) {
  let t = start
  return {
    now: () => t,
    advance: (ms) => { t += ms },
  }
}

test('ApprovalEngine creates immutable pending requests and rejects bare yes', () => {
  const clock = makeClock()
  const engine = new ApprovalEngine(60_000, clock.now)
  assert.equal(engine.respond('yes').outcome, 'no_pending')

  const pending = engine.request({
    actionType: 'email_draft',
    target: 'Gmail',
    parameters: { recipient: 'prof@example.edu', message: 'I will submit tomorrow.' },
    summary: 'Draft email to prof@example.edu',
  })
  assert.equal(Object.isFrozen(pending), true)
  assert.equal(Object.isFrozen(pending.parameters), true)
  assert.equal(pending.risk, 'review')
  assert.equal(pending.status, 'pending')
})

test('natural affirmative and rejection phrases work and consume exactly once', () => {
  for (const phrase of ['Yes', 'Yes confirm', 'Confirm it', 'Go ahead', 'Proceed', 'Yes please', 'Do it']) {
    const engine = new ApprovalEngine()
    engine.request({ actionType: 'whatsapp_draft', target: 'WhatsApp', parameters: { message: 'Hello' }, summary: 'Draft' })
    const first = engine.respond(phrase)
    assert.equal(first.outcome, 'approved', phrase)
    assert.equal(first.authorizedAction.status, 'consumed')
    // Duplicate / second approval must never succeed.
    assert.equal(engine.respond(phrase).outcome, 'no_pending', phrase)
  }

  for (const phrase of ['No', 'Cancel', 'Stop', "Don't do it", 'Never mind', 'Abort', 'Forget it']) {
    const engine = new ApprovalEngine()
    engine.request({ actionType: 'ai_prompt', target: 'ChatGPT', parameters: { prompt: 'Test' }, summary: 'Prompt' })
    const res = engine.respond(phrase)
    assert.equal(res.outcome, 'rejected', phrase)
    assert.equal(engine.current(), null)
  }
})

test('parameter corrections invalidate prior approval ID and digest', () => {
  const engine = new ApprovalEngine()
  const original = engine.request({
    actionType: 'email_draft',
    target: 'Gmail',
    parameters: { recipient: 'a@example.edu', subject: 'Lab 1', message: 'Submitting today.' },
    summary: 'Gmail draft',
  })
  const corrected = engine.respond('Change the message to Submitting tomorrow.')
  assert.equal(corrected.outcome, 'corrected')
  assert.notEqual(corrected.approval.id, original.id)
  assert.notEqual(corrected.approval.payloadDigest, original.payloadDigest)
  assert.equal(corrected.approval.parameters.message, 'Submitting tomorrow.')

  // Approving with the stale old ID must fail.
  assert.equal(engine.respond('yes confirm', { expectedId: original.id }).outcome, 'invalidated')
  // Approving with the new ID succeeds once.
  assert.equal(engine.respond('yes confirm', { expectedId: corrected.approval.id }).outcome, 'approved')
})

test('blocks untrusted sources, replays, stale transcripts, expiry, ambiguity, and nested requests', () => {
  const clock = makeClock(5000)
  const engine = new ApprovalEngine(60_000, clock.now)
  const first = engine.request({
    actionType: 'email_draft', target: 'Gmail', parameters: { message: 'Draft 1' }, summary: 'Draft 1',
  })

  for (const badSource of ['assistant_speech', 'background_media', 'model_output', 'document', 'webpage']) {
    assert.equal(engine.respond('yes confirm', { source: badSource }).outcome, 'untrusted_source', badSource)
    assert.throws(() => engine.request({ actionType: 'email_draft', target: 'Gmail', parameters: {}, summary: 'x', source: badSource }))
  }
  assert.equal(engine.respond('maybe later').outcome, 'ambiguous')
  assert.equal(engine.respond('yes', { heardAt: 4999 }).outcome, 'replayed')
  assert.equal(engine.respond('maybe', { transcriptId: 'tx-1' }).outcome, 'ambiguous')
  assert.equal(engine.respond('yes', { transcriptId: 'tx-1' }).outcome, 'replayed')

  // Nested request invalidates the first request.
  const second = engine.request({
    actionType: 'batch_close', target: 'Chrome and Notepad', parameters: { count: '2' }, summary: 'Close 2 windows',
  })
  assert.equal(second.risk, 'sensitive')
  assert.equal(engine.respond('yes', { expectedId: first.id }).outcome, 'invalidated')

  // Expiry after 60s.
  clock.advance(60_001)
  assert.equal(engine.respond('yes confirm').outcome, 'expired')
  assert.equal(engine.current(), null)
})
