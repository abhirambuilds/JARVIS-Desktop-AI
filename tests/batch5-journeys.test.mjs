import test from 'node:test'
import assert from 'node:assert/strict'
import {TaskFlow} from '../src/tasks.ts'
import {DEFAULT_ROUTINES, stripPlatformSuffix} from '../src/routines.ts'
import {TaskOrchestrator} from '../src/orchestrator.ts'

test('Prompt 042/044: inline WhatsApp phone & spoken email punctuation parse cleanly', () => {
  const flow = new TaskFlow()
  const t1 = flow.turn('draft a new email to alice underscore dev at example dot co dot in', false)
  assert.equal(t1.message, 'What is the subject?')
  const t2 = flow.turn('Lab update', false)
  assert.equal(t2.message, 'What should the message say?')
  const t3 = flow.turn('Submitting tomorrow', false)
  assert.equal(t3.review.recipient, 'alice_dev@example.co.in')
  assert.equal(t3.review.service, 'Gmail')

  // Reject malformed email and keep review blocked.
  const tBad = flow.turn('change the recipient to alice at incomplete', false)
  assert.match(tBad.message, /email address/i)
  assert.equal(flow.turn('yes confirm', false).task, undefined)
  flow.turn('cancel', false)

  // Inline WhatsApp number extracts directly and asks for body.
  const wa1 = flow.turn('draft a WhatsApp message to +1 555 010 9988', false)
  assert.equal(wa1.message, 'What should the message say?')
  const wa2 = flow.turn('Meet at 3 pm', false)
  assert.equal(wa2.review.recipient, '15550109988')
  assert.equal(wa2.review.service, 'WhatsApp')
})

test('Prompt 048/049/050: routines preserve quoted suffixes and orchestrator strips secrets on checkpoint', async () => {
  assert.equal(stripPlatformSuffix('"quantum tunneling on YouTube"').query, 'quantum tunneling on YouTube')
  assert.equal(stripPlatformSuffix('electric vehicles on Google').app, 'Google Search')
  assert.ok(DEFAULT_ROUTINES.length >= 20)

  const orch = new TaskOrchestrator()
  orch.statuses = {step1: 'verified', step2: 'unknown'}
  orch.completedExternal.add('step2')
  const cp = orch.checkpoint('plan-alpha', {
    docId: 'doc_123',
    approvalToken: 'secret-token-should-drop',
    apiKey: 'sk-1234567890abcdef',
  })
  assert.equal(cp.refs.docId, 'doc_123')
  assert.equal(cp.refs.approvalToken, undefined)
  assert.equal(cp.refs.apiKey, undefined)
  assert.deepEqual(cp.completedExternal, ['step2'])
  assert.equal(orch.restoreCheckpoint(cp).ok, true)
})
