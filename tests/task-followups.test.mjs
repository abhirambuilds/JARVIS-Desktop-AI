import test from 'node:test'
import assert from 'node:assert/strict'
import {TaskFlow} from '../src/tasks.ts'

function readyEmail(flow) {
  flow.turn('draft an email', false)
  flow.turn('sam at example dot com', false)
  flow.turn('Lab report', false)
  const res = flow.turn('Submitting tomorrow morning', false)
  assert.ok(res.review)
  return res
}

function readyWhatsApp(flow) {
  flow.turn('draft a whatsapp message', false)
  flow.turn('+91 98765 43210', false)
  const res = flow.turn('On my way', false)
  assert.ok(res.review)
  return res
}

test('bare "change the recipient" invalidates review, rejects stale yes, and re-issues on valid email', () => {
  const flow = new TaskFlow()
  readyEmail(flow)

  const ask = flow.turn('change the recipient', false)
  assert.equal(ask.task, undefined)
  assert.equal(ask.review, undefined)
  assert.equal(ask.message, 'What email address should I use?')

  // Stale affirmative while waiting for replacement must NOT execute old draft.
  const stale = flow.turn('yes', false)
  assert.equal(stale.task, undefined)
  assert.equal(stale.review, undefined)
  assert.match(stale.message, /cleared|email address/i)

  // Malformed email keeps waiting without issuing review or task.
  const bad = flow.turn('not an email address', false)
  assert.equal(bad.task, undefined)
  assert.equal(bad.review, undefined)
  assert.match(bad.message, /full email address/i)

  // Another stale yes still does nothing.
  assert.equal(flow.turn('confirm', false).task, undefined)

  // Valid replacement issues a new review with unchanged subject & message.
  const updated = flow.turn('alex at example dot edu', false)
  assert.equal(updated.task, undefined)
  assert.deepEqual(updated.review, {
    service: 'Gmail',
    recipient: 'alex@example.edu',
    subject: 'Lab report',
    content: 'Submitting tomorrow morning',
  })

  // Explicit approval now consumes the updated draft exactly once.
  const approved = flow.turn('yes, confirm', false)
  assert.deepEqual(approved.task, updated.review)
  assert.equal(flow.turn('yes', false).task, undefined)
})

test('bare "change the message" and empty trailing "to" ask one follow-up and preserve recipient', () => {
  const flow = new TaskFlow()
  readyEmail(flow)

  const ask = flow.turn('change the message', false)
  assert.equal(ask.review, undefined)
  assert.equal(ask.task, undefined)
  assert.equal(ask.message, 'What should the message say?')

  assert.equal(flow.turn('go ahead', false).task, undefined)

  const updated = flow.turn('Please check the attached PDF', false)
  assert.deepEqual(updated.review, {
    service: 'Gmail',
    recipient: 'sam@example.com',
    subject: 'Lab report',
    content: 'Please check the attached PDF',
  })

  // Trailing "to " with no value should also trigger a follow-up.
  const trailing = flow.turn('update the subject to ', false)
  assert.equal(trailing.review, undefined)
  assert.equal(trailing.message, 'What is the subject?')
  assert.equal(flow.turn('do it', false).task, undefined)

  const updated2 = flow.turn('Final lab report', false)
  assert.equal(updated2.review.subject, 'Final lab report')
  assert.deepEqual(flow.turn('confirm', false).task, updated2.review)
})

test('bare WhatsApp recipient follow-up rejects malformed phone numbers', () => {
  const flow = new TaskFlow()
  readyWhatsApp(flow)

  const ask = flow.turn('change recipient', false)
  assert.equal(ask.message, 'What phone number, including country code?')
  assert.equal(flow.turn('yes', false).task, undefined)

  const bad = flow.turn('00123', false)
  assert.equal(bad.review, undefined)
  assert.match(bad.message, /country code/i)

  const updated = flow.turn('+91 91234 56789', false)
  assert.equal(updated.review.recipient, '919123456789')
  assert.equal(updated.review.content, 'On my way')
  assert.deepEqual(flow.turn('yes', false).task, updated.review)
})

test('invalid inline correction invalidates prior review and blocks stale yes', () => {
  const flow = new TaskFlow()
  readyEmail(flow)

  const bad = flow.turn('change the recipient to invalid-email', false)
  assert.equal(bad.review, undefined)
  assert.match(bad.message, /full email address/i)
  assert.equal(flow.turn('yes', false).task, undefined)

  const fixed = flow.turn('prof at school dot edu', false)
  assert.equal(fixed.review.recipient, 'prof@school.edu')
})

test('context switch and cancel clear pending follow-up state safely', () => {
  const flow = new TaskFlow()
  readyEmail(flow)
  flow.turn('change the message', false)

  // Context switch returns undefined so normal app routing runs and clears draft.
  assert.equal(flow.turn('open calculator', false), undefined)
  assert.equal(flow.turn('yes', false).task, undefined)

  readyWhatsApp(flow)
  flow.turn('change the recipient', false)
  assert.equal(flow.turn('cancel', false).message, 'Cancelled.')
  assert.equal(flow.turn('yes', false).task, undefined)
})

test('unsupported bare field correction clears confirmation instead of executing stale prompt', () => {
  const flow = new TaskFlow()
  const review = flow.turn('Ask ChatGPT to explain BFS', false)
  assert.ok(review.review)

  const unsupported = flow.turn('change the recipient', false)
  assert.equal(unsupported.review, undefined)
  assert.equal(unsupported.task, undefined)
  assert.match(unsupported.message, /does not have a recipient field/i)

  // Prior confirmation was invalidated, so bare yes must not run.
  assert.equal(flow.turn('yes', false).task, undefined)
})

test('preview mode never returns an executable task even across corrections', () => {
  const flow = new TaskFlow()
  const p = flow.turn('Ask Claude to summarize chapter 1', true)
  assert.match(p.message, /Preview only/i)
  assert.equal(p.review, undefined)
  assert.equal(p.task, undefined)
  assert.equal(flow.turn('yes', true).task, undefined)
})

test('switching pending correction field works cleanly before answering the first', () => {
  const flow = new TaskFlow()
  readyEmail(flow)
  assert.equal(flow.turn('change the recipient', false).message, 'What email address should I use?')
  assert.equal(flow.turn('change the message', false).message, 'What should the message say?')
  const updated = flow.turn('Updated note only', false)
  assert.equal(updated.review.recipient, 'sam@example.com')
  assert.equal(updated.review.content, 'Updated note only')
})
