import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AcknowledgementPicker,
  PERSONALITIES,
  clampSpeed,
  conversationCommand,
  formatForSpeech,
  timeGreeting,
} from '../src/personality.ts'
import { stopCommand } from '../src/voice-gate.ts'
import { ApprovalEngine } from '../src/approval.ts'

test('two distinct original assistant personalities without excessive "Sir"', () => {
  assert.deepEqual(Object.keys(PERSONALITIES), ['jarvis', 'friday'])
  assert.equal(PERSONALITIES.jarvis.gender, 'male')
  assert.equal(PERSONALITIES.friday.gender, 'female')
  assert.notEqual(PERSONALITIES.jarvis.stylePrompt, PERSONALITIES.friday.stylePrompt)
  assert.equal(timeGreeting('jarvis', new Date(2026, 4, 15, 9, 0)), 'Good morning. Jarvis online and standing by.')
  assert.equal(timeGreeting('jarvis', new Date(2026, 4, 15, 9, 0), true), 'Good morning, sir. Jarvis online and standing by.')
  assert.equal(timeGreeting('friday', new Date(2026, 4, 15, 14, 0)), 'Good afternoon. Friday here—how can I help?')
  assert.match(timeGreeting('jarvis', new Date(2026, 4, 15, 19, 0)), /^Good evening\./)
  assert.match(timeGreeting('friday', new Date(2026, 4, 15, 23, 0)), /^Working late\./)
})

test('AcknowledgementPicker varies responses and avoids repeating back-to-back', () => {
  const picker = new AcknowledgementPicker()
  const j1 = picker.pick('jarvis', 'open', 'Calculator')
  const j2 = picker.pick('jarvis', 'open', 'Calculator')
  const j3 = picker.pick('jarvis', 'open', 'Calculator')
  assert.notEqual(j1, j2)
  assert.notEqual(j2, j3)
  assert.match(j1, /Calculator/)

  const f1 = picker.pick('friday', 'open', 'WhatsApp')
  const f2 = picker.pick('friday', 'open', 'WhatsApp')
  assert.notEqual(f1, f2)
  assert.match(f1, /WhatsApp/)
})

test('formatForSpeech expands engineering units, symbols, and removes markdown', () => {
  assert.equal(
    formatForSpeech('**Current**: i = C × dV/dt with 10 μF gives 10 mA at 4.7 kΩ and 2.4 GHz'),
    'Current: i equals C times d V by d t with 10 microfarads gives 10 milliamps at 4.7 kilohms and 2.4 gigahertz',
  )
  assert.equal(formatForSpeech('Learn `C++` in VS Code (`PDF`, 25°C)'), 'Learn C plus plus in V S Code (P D F, 25 degrees Celsius)')
  assert.equal(formatForSpeech('x ≈ 3 ≤ 5 ≥ 2'), 'x approximately 3 less than or equal to 5 greater than or equal to 2')
})

test('conversation commands control speed, verbosity, agent switch, and repeat without bypassing approval', () => {
  assert.deepEqual(conversationCommand('speak slower'), { kind: 'speed', delta: 'slower' })
  assert.deepEqual(conversationCommand('speak faster'), { kind: 'speed', delta: 'faster' })
  assert.deepEqual(conversationCommand('back to normal speed'), { kind: 'speed', delta: 'normal' })
  assert.deepEqual(conversationCommand('keep it short'), { kind: 'verbosity', value: 'short' })
  assert.deepEqual(conversationCommand('explain in detail'), { kind: 'verbosity', value: 'detailed' })
  assert.deepEqual(conversationCommand('switch to friday'), { kind: 'switch', speaker: 'friday' })
  assert.deepEqual(conversationCommand('switch to jarvis'), { kind: 'switch', speaker: 'jarvis' })
  assert.deepEqual(conversationCommand('repeat that'), { kind: 'repeat' })
  assert.equal(clampSpeed(0.5), 0.75)
  assert.equal(clampSpeed(2.0), 1.35)

  // Preferences never bypass or approve a pending action.
  const engine = new ApprovalEngine()
  engine.request({ actionType: 'email_draft', target: 'Gmail', parameters: { message: 'Hi' }, summary: 'Draft' })
  assert.equal(engine.respond('keep it short').outcome, 'ambiguous')
  assert.equal(engine.respond('speak faster').outcome, 'ambiguous')
  assert.ok(engine.current())
})

test('stopCommand supports natural interruption phrases', () => {
  for (const phrase of ['Jarvis stop', 'Friday stop', 'Stop speaking', "That's enough", 'Be quiet']) {
    assert.equal(stopCommand(phrase, 'jarvis'), true, phrase)
    assert.equal(stopCommand(phrase, 'friday'), true, phrase)
  }
})
