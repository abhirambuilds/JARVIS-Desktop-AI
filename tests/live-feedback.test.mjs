import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { TaskFlow } from '../src/tasks.ts'
import { ApprovalEngine, classifyApprovalUtterance } from '../src/approval.ts'
import { address, stopCommand } from '../src/voice-gate.ts'
import { deskAction } from '../src/desk-commands.ts'

test('draft a new email + spoken multi-dot / at-the-rate email parsing', () => {
  const flow = new TaskFlow()
  assert.match(flow.turn('draft a new email', false).message, /email address/i)
  assert.match(flow.turn('abhi dot reddy at the rate g mail dot com', false).message, /subject/i)
  assert.match(flow.turn('Lab update', false).message, /message say/i)
  const review = flow.turn('I submitted the report', false)
  assert.equal(review.review?.recipient, 'abhi.reddy@gmail.com')
  assert.equal(review.review?.subject, 'Lab update')

  for (const [spoken, expected] of [
    ['prof underscore sharma at example dot ac dot in', 'prof_sharma@example.ac.in'],
    ['john dash doe plus 1 at out look dot com', 'john-doe+1@outlook.com'],
    ['send it to sam at gmailcom', 'sam@gmail.com'],
  ]) {
    const f = new TaskFlow()
    f.turn('new email', false)
    f.turn(spoken, false)
    f.turn('Test', false)
    const r = f.turn('Hello', false)
    assert.equal(r.review?.recipient, expected, spoken)
  }
})

test('yes confirm variants approve and never cancel', () => {
  const phrases = [
    'yes confirm', 'Yes, confirm.', 'yes confirm it', 'yes confirmed',
    'yeah confirm', 'yep confirm', 'ok confirm', 'okay confirm',
    'confirm yes', 'yes please confirm', 'uh yes confirm', 'sure confirm',
  ]
  for (const phrase of phrases) {
    assert.equal(classifyApprovalUtterance(phrase).kind, 'approve', phrase)
    const flow = new TaskFlow()
    flow.turn('draft a new email', false)
    flow.turn('abhi at example dot com', false)
    flow.turn('Subj', false)
    flow.turn('Body', false)
    const res = flow.turn(phrase, false)
    assert.equal(res.task?.recipient, 'abhi@example.com', phrase)
  }

  const engine = new ApprovalEngine(60_000, () => 1_000)
  const card = engine.request({
    actionType: 'email_draft',
    target: 'Gmail',
    parameters: { recipient: 'a@b.com', subject: 'Hi', content: 'Test' },
    summary: 'Open draft?',
  })
  const amb = engine.respond('hmm what was that', { expectedId: card.id })
  assert.equal(amb.outcome, 'ambiguous')
  assert.ok(engine.current(), 'ambiguous input must keep pending card open')
  const ok = engine.respond('yes confirm', { expectedId: card.id })
  assert.equal(ok.outcome, 'approved')
  assert.equal(engine.current(), null)
})

test('stopCommand matches natural Jarvis and Friday interruptions', () => {
  for (const phrase of [
    'jarvis stop', 'Jarvis, stop.', 'jervis stop', 'friday stop', 'Friday, stop speaking',
    'stop jarvis', 'stop friday', 'stop talking', 'quiet jarvis', 'hold on stop', 'okay stop',
  ]) {
    assert.equal(stopCommand(phrase, 'jarvis'), true, phrase)
  }
  assert.equal(stopCommand('please explain ohm law', 'jarvis'), false)
  assert.equal(stopCommand('open calculator', 'friday'), false)
})

test('deskAction covers fullscreen, exitFullscreen, takePhoto, and gesture practice without breaking stale checks', () => {
  assert.equal(deskAction('full screen'), 'fullscreen')
  assert.equal(deskAction('make screen full screen'), 'fullscreen')
  assert.equal(deskAction('remove full screen'), 'exitFullscreen')
  assert.equal(deskAction('exit full screen'), 'exitFullscreen')
  assert.equal(deskAction('take a photo of me'), 'takePhoto')
  assert.equal(deskAction('take a selfie'), 'takePhoto')
  assert.equal(deskAction('gesture practice'), 'practice')
  assert.equal(deskAction('practice gestures'), 'practice')
  // Keep desk.test.mjs invariant: zoom in belongs in backend/input_actions.py, NOT desk-commands.ts.
  assert.equal(deskAction('zoom in'), undefined)
  assert.ok(address('Jarvis, take a photo of me', false))
  assert.ok(address('Friday, full screen', false))
})

test('ModelDesk rotation no longer resets simulation state and voice.ts uses rolling streaming', () => {
  const modelDesk = fs.readFileSync(path.resolve('src/phase09/ModelDesk.tsx'), 'utf8')
  assert.match(modelDesk, /simConfigKey/)
  assert.match(modelDesk, /setPointerCapture/)
  assert.match(modelDesk, /Turntable/)

  const voice = fs.readFileSync(path.resolve('src/voice.ts'), 'utf8')
  assert.match(voice, /await this\.playout\.enqueue\(blob,request\.signal/)
  assert.match(voice, /rendering \|\| this\.playout\.size>=3/)
  assert.match(voice, /this\.playout\.stop\(\)/)
  assert.match(voice, /rewriteLastReply\('shorter'/)
  assert.match(voice, /rewriteLastReply\('simpler'/)
  assert.match(voice, /I did not catch that confirmation/)
  assert.doesNotMatch(voice, /else if\(!emitted && remaining\.length<198\)/)
})
