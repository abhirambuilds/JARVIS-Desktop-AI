import test from 'node:test'
import assert from 'node:assert/strict'
import {ApprovalEngine} from '../src/approval.ts'
import {TaskFlow} from '../src/tasks.ts'
import {AcknowledgementPicker, conversationCommand, PERSONALITIES, timeGreeting} from '../src/personality.ts'
import {stopCommand} from '../src/voice-gate.ts'

// 42 realistic multi-turn Phase 06 conversation journeys (mocked/pure state, zero external actions).
// Covers both JARVIS and FRIDAY personalities, bare corrections, readbacks, and all 9 approval invalidations.

function runDraft(flow, service, fields) {
  const start = service === 'Gmail' ? 'draft an email' : service === 'WhatsApp' ? 'draft a whatsapp message' : `Ask ${service} to ${fields[0]}`
  let out = flow.turn(start, false)
  if (service === 'Gmail' || service === 'WhatsApp') {
    for (const f of fields) out = flow.turn(f, false)
  }
  return out
}

test('42 realistic Phase 06 multi-turn conversation journeys (JARVIS & FRIDAY)', t => {
  let count = 0
  const check = (name, fn) => {
    fn()
    count++
  }
  const acks = new AcknowledgementPicker()

  // Journeys 1–6: Personality greetings, tones, repeat, shorter, simpler, switch
  check('J01 JARVIS morning greeting without excessive Sir', () => {
    const g = timeGreeting('jarvis', new Date(2026, 11, 28, 9, 0), false)
    assert.match(g, /Good morning.*Jarvis/i)
    assert.equal(/sir/i.test(g), false)
  })
  check('J02 FRIDAY evening greeting distinct from JARVIS', () => {
    const g = timeGreeting('friday', new Date(2026, 11, 28, 19, 0), false)
    assert.match(g, /Good evening.*Friday/i)
    assert.notEqual(PERSONALITIES.jarvis.tone, PERSONALITIES.friday.tone)
  })
  check('J03 Make it shorter maps to short verbosity', () => {
    assert.deepEqual(conversationCommand('make it shorter'), {kind: 'verbosity', value: 'short'})
  })
  check('J04 Explain more simply maps cleanly', () => {
    assert.deepEqual(conversationCommand('explain more simply'), {kind: 'verbosity', value: 'short'})
  })
  check('J05 Repeat that maps cleanly', () => {
    assert.deepEqual(conversationCommand('repeat that'), {kind: 'repeat'})
  })
  check('J06 Switch agent JARVIS <-> FRIDAY', () => {
    assert.deepEqual(conversationCommand('switch to friday'), {kind: 'switch', speaker: 'friday'})
    assert.deepEqual(conversationCommand('switch to jarvis'), {kind: 'switch', speaker: 'jarvis'})
  })

  // Journeys 7–14: Varied non-repeating acknowledgements across both agents
  for (const [idx, [speaker, verb, target]] of [
    ['jarvis', 'open', 'Calculator'], ['jarvis', 'close', 'Notepad'],
    ['jarvis', 'minimize', 'Chrome'], ['jarvis', 'restore', 'Chrome'],
    ['friday', 'open', 'WhatsApp'], ['friday', 'close', 'Edge'],
    ['friday', 'focus', 'VS Code'], ['friday', 'search', 'YouTube'],
  ].entries()) {
    check(`J${String(7 + idx).padStart(2, '0')} ${speaker} varied ack ${verb} ${target}`, () => {
      const a = acks.pick(speaker, verb, target)
      const b = acks.pick(speaker, verb, target)
      assert.notEqual(a, b)
    })
  }

  // Journeys 15–22: Complete Gmail & WhatsApp drafts with bare corrections & readback
  check('J15 Gmail draft -> confirm once -> replay blocked', () => {
    const f = new TaskFlow()
    const rev = runDraft(f, 'Gmail', ['prof at uni dot edu', 'Lab', 'Ready for review'])
    assert.ok(rev.review)
    assert.equal(f.turn('yes, confirm', false).task.recipient, 'prof@uni.edu')
    assert.equal(f.turn('yes', false).task, undefined)
  })
  check('J16 Gmail bare change recipient -> stale yes blocked -> valid email -> confirm', () => {
    const f = new TaskFlow()
    runDraft(f, 'Gmail', ['a at b dot com', 'Sub', 'Hello'])
    assert.equal(f.turn('change the recipient', false).message, 'What email address should I use?')
    assert.equal(f.turn('yes', false).task, undefined)
    assert.equal(f.turn('c at d dot edu', false).review.recipient, 'c@d.edu')
    assert.equal(f.turn('confirm', false).task.recipient, 'c@d.edu')
  })
  check('J17 Gmail bare change subject -> stale confirm blocked -> valid subject -> approve', () => {
    const f = new TaskFlow()
    runDraft(f, 'Gmail', ['a at b dot com', 'Old', 'Hello'])
    assert.equal(f.turn('change the subject', false).message, 'What is the subject?')
    assert.equal(f.turn('confirm', false).task, undefined)
    assert.equal(f.turn('New subject', false).review.subject, 'New subject')
    assert.equal(f.turn('do it', false).task.subject, 'New subject')
  })
  check('J18 Gmail bare change message -> malformed ignore not hit -> valid replacement', () => {
    const f = new TaskFlow()
    runDraft(f, 'Gmail', ['a at b dot com', 'Sub', 'Old text'])
    assert.equal(f.turn('change the message', false).message, 'What should the message say?')
    assert.equal(f.turn('go ahead', false).task, undefined)
    assert.equal(f.turn('New body text', false).review.content, 'New body text')
    assert.equal(f.turn('yes please', false).task.content, 'New body text')
  })
  check('J19 Gmail return to unfinished draft after malformed email retry', () => {
    const f = new TaskFlow()
    runDraft(f, 'Gmail', ['a at b dot com', 'Sub', 'Note'])
    f.turn('change the recipient', false)
    assert.match(f.turn('bad@', false).message, /full email/i)
    assert.match(f.turn('still-bad', false).message, /full email/i)
    const rev = f.turn('good at example dot org', false)
    assert.equal(rev.review.recipient, 'good@example.org')
    assert.equal(rev.review.subject, 'Sub')
    assert.equal(rev.review.content, 'Note')
  })
  check('J20 WhatsApp draft -> bare change recipient -> invalid phone -> valid phone -> confirm', () => {
    const f = new TaskFlow()
    runDraft(f, 'WhatsApp', ['+91 98765 43210', 'See you at 5'])
    assert.equal(f.turn('change the recipient', false).message, 'What phone number, including country code?')
    assert.equal(f.turn('yes', false).task, undefined)
    assert.match(f.turn('1234', false).message, /country code/i)
    assert.equal(f.turn('+91 91234 56789', false).review.recipient, '919123456789')
    assert.equal(f.turn('yes', false).task.recipient, '919123456789')
  })
  check('J21 WhatsApp draft cancel that / start over', () => {
    const f = new TaskFlow()
    runDraft(f, 'WhatsApp', ['+91 98765 43210', 'Hello'])
    assert.equal(f.turn('cancel', false).message, 'Cancelled.')
    assert.equal(f.turn('yes', false).task, undefined)
  })
  check('J22 ChatGPT prompt -> inline correction -> replace it with -> confirm', () => {
    const f = new TaskFlow()
    runDraft(f, 'ChatGPT', ['explain recursion'])
    assert.equal(f.turn('change the prompt to explain BFS', false).review.content, 'explain BFS')
    assert.equal(f.turn('replace it with explain DFS in Python', false).review.content, 'explain DFS in Python')
    assert.equal(f.turn('proceed', false).task.content, 'explain DFS in Python')
  })

  // Journeys 23–34: ApprovalEngine invalidations (all 9 required triggers + untrusted sources)
  check('J23 Bare yes with no pending approval executes nothing', () => {
    const a = new ApprovalEngine()
    assert.equal(a.respond('yes').outcome, 'no_pending')
  })
  check('J24 Correction invalidates previous approval ID and digest', () => {
    const a = new ApprovalEngine()
    const r1 = a.request({actionType: 'email_draft', target: 'Gmail', parameters: {recipient: 'a@b.com', subject: 'S', message: 'M1'}, summary: 'S'})
    const corr = a.respond('Change the message to M2')
    assert.equal(corr.outcome, 'corrected')
    assert.notEqual(corr.approval.id, r1.id)
    assert.notEqual(corr.approval.payloadDigest, r1.payloadDigest)
    assert.equal(a.respond('yes', {expectedId: r1.id}).outcome, 'invalidated')
  })
  check('J25 Cancellation invalidates approval permanently', () => {
    const a = new ApprovalEngine()
    a.request({actionType: 'whatsapp_draft', target: 'WhatsApp', parameters: {message: 'Hi'}, summary: 'Hi'})
    assert.equal(a.respond('cancel').outcome, 'rejected')
    assert.equal(a.respond('yes').outcome, 'no_pending')
  })
  check('J26 Expiry at exact TTL boundary invalidates approval', () => {
    let now = 1000
    const a = new ApprovalEngine(60_000, () => now)
    a.request({actionType: 'ai_prompt', target: 'Claude', parameters: {prompt: 'P'}, summary: 'P'})
    now += 60_000
    assert.equal(a.respond('yes').outcome, 'expired')
  })
  check('J27 Unrelated conversation cancels TaskFlow draft', () => {
    const f = new TaskFlow()
    runDraft(f, 'ChatGPT', ['explain queues'])
    assert.equal(f.turn('open calculator', false), undefined)
    assert.equal(f.turn('yes', false).task, undefined)
  })
  check('J28 Non-matching utterance cancels completed TaskFlow draft', () => {
    const f = new TaskFlow()
    runDraft(f, 'Claude', ['explain heaps'])
    assert.match(f.turn('random side remark', false).message, /cancelled/i)
    assert.equal(f.turn('yes', false).task, undefined)
  })
  check('J29 Preview mode change clears TaskFlow draft', () => {
    const f = new TaskFlow()
    runDraft(f, 'ChatGPT', ['explain graphs'])
    assert.equal(f.turn('yes', true).task, undefined)
    assert.equal(f.turn('yes', false).task, undefined)
  })
  check('J30 Stop command interrupts either assistant and cancels TaskFlow', () => {
    assert.equal(stopCommand('Jarvis stop', 'friday'), true)
    assert.equal(stopCommand('Friday stop', 'jarvis'), true)
    const f = new TaskFlow()
    runDraft(f, 'Gmail', ['a@b.com', 'S', 'M'])
    assert.equal(f.turn('stop', false).message, 'Cancelled.')
    assert.equal(f.turn('yes', false).task, undefined)
  })
  check('J31 Duplicate recognition transcript ID blocked', () => {
    const a = new ApprovalEngine()
    a.request({actionType: 'ai_prompt', target: 'ChatGPT', parameters: {prompt: 'Hi'}, summary: 'Hi'})
    assert.equal(a.respond('maybe', {transcriptId: 't1'}).outcome, 'ambiguous')
    assert.equal(a.respond('yes', {transcriptId: 't1'}).outcome, 'replayed')
  })
  check('J32 Replay remains blocked after burst of > 256 distinct transcripts (FIFO fix)', () => {
    let now = 5000
    const a = new ApprovalEngine(60_000, () => now)
    a.request({actionType: 'ai_prompt', target: 'ChatGPT', parameters: {prompt: 'Hi'}, summary: 'Hi'})
    assert.equal(a.respond('hmm', {transcriptId: 'first-t'}).outcome, 'ambiguous')
    for (let i = 0; i < 300; i++) {
      assert.equal(a.respond('hmm', {transcriptId: `noise-${i}`}).outcome, 'ambiguous')
    }
    assert.equal(a.respond('yes', {transcriptId: 'first-t'}).outcome, 'replayed')
  })
  check('J33 Concurrent confirmations consume draft strictly once', () => {
    const a = new ApprovalEngine()
    a.request({actionType: 'email_draft', target: 'Gmail', parameters: {recipient: 'x@y.com', subject: 'Hi', message: 'Go'}, summary: 'Go'})
    const r1 = a.respond('yes, confirm')
    const r2 = a.respond('yes, confirm')
    assert.equal(r1.outcome, 'approved')
    assert.equal(r2.outcome, 'no_pending')
    assert.equal(r2.authorizedAction, undefined)
  })
  check('J34 Competing new draft invalidates older pending ID', () => {
    const a = new ApprovalEngine()
    const first = a.request({actionType: 'ai_prompt', target: 'ChatGPT', parameters: {prompt: 'Old'}, summary: 'Old'})
    const second = a.request({actionType: 'ai_prompt', target: 'Claude', parameters: {prompt: 'New'}, summary: 'New'})
    assert.equal(a.respond('yes', {expectedId: first.id}).outcome, 'invalidated')
    assert.equal(a.respond('yes', {expectedId: second.id}).authorizedAction.target, 'Claude')
  })

  // Journeys 35–42: Untrusted sources, stale timestamps, ambiguous yes, assistant switch reset
  for (const [idx, src] of [
    'model_output', 'document', 'webpage', 'assistant_speech', 'background_media',
  ].entries()) {
    check(`J${35 + idx} Untrusted source "${src}" cannot authorize or create requests`, () => {
      const a = new ApprovalEngine()
      assert.throws(() => a.request({actionType: 'ai_prompt', target: 'ChatGPT', parameters: {prompt: 'X'}, summary: 'X', source: src}))
      a.request({actionType: 'ai_prompt', target: 'ChatGPT', parameters: {prompt: 'X'}, summary: 'X'})
      assert.equal(a.respond('yes, confirm', {source: src}).outcome, 'untrusted_source')
      assert.ok(a.current())
    })
  }
  check('J40 Transcript older than request creation time rejected', () => {
    const now = 5000
    const a = new ApprovalEngine(60_000, () => now)
    a.request({actionType: 'ai_prompt', target: 'Claude', parameters: {prompt: 'Hi'}, summary: 'Hi'})
    assert.equal(a.respond('yes', {heardAt: 4999}).outcome, 'replayed')
  })
  check('J41 Ambiguous reply does not execute or silently discard', () => {
    const a = new ApprovalEngine()
    a.request({actionType: 'ai_prompt', target: 'ChatGPT', parameters: {prompt: 'Hi'}, summary: 'Hi'})
    assert.equal(a.respond('yeah maybe later').outcome, 'ambiguous')
    assert.ok(a.current())
  })
  check('J42 Switching task draft replaces older unfinished draft safely', () => {
    const f = new TaskFlow()
    runDraft(f, 'Gmail', ['a@b.com', 'S', 'Old'])
    const n = f.turn('Ask Claude to explain induction', false)
    assert.equal(n.review.service, 'Claude')
    assert.equal(f.turn('yes', false).task.service, 'Claude')
    assert.equal(f.turn('yes', false).task, undefined)
  })

  assert.ok(count >= 40, `expected >= 40 journeys, got ${count}`)
  t.diagnostic(`CONVERSATION_JOURNEYS=${count}`)
})
