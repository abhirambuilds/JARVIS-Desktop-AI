import test from 'node:test'
import assert from 'node:assert/strict'
import {address, agents, assistantName, isClapAfterName, stopCommand} from '../src/voice-gate.ts'

test('only two agents, with independent wake and signature commands', () => {
  assert.deepEqual(Object.keys(agents), ['jarvis', 'friday'])
  for (const [speaker, {name, command}] of Object.entries(agents)) {
    assert.deepEqual(address('Wake up, ' + name + '!'), {speaker, command:''})
    assert.deepEqual(address(name + ', ' + command), {speaker, command})
    assert.equal(assistantName(name + '.'), speaker)
    assert.equal(address(name), null)
    assert.deepEqual(address(name + ', wake up!'), {speaker, command:''})
    assert.deepEqual(address(name + ', wake up, open WhatsApp.'), {speaker, command:'open WhatsApp.'})
    assert.equal(stopCommand('Do not stop.', speaker), false)
    assert.equal(stopCommand(name + ', stop.', speaker), true)
  }
  assert.equal(stopCommand('Friday, stop.', 'jarvis'), true)
  assert.equal(stopCommand('Jarvis, stop.', 'friday'), true)
  assert.equal(stopCommand('Stop speaking.', 'friday'), true)
})

test('keep the question intact and ignore incidental names in standby', () => {
  assert.deepEqual(address('Hey Friday, what is 2.5 + 1?'), {speaker:'friday',command:'what is 2.5 + 1?'})
  assert.equal(address('Friday is a day off.'), null)
  assert.equal(address('See you Friday.'), null)
  assert.deepEqual(address('Jarvis, open ChatGPT.'),{speaker:'jarvis',command:'open ChatGPT.'})
  assert.deepEqual(address('Friday, search Google for C++.'),{speaker:'friday',command:'search Google for C++.'})
  assert.equal(address('Jarvis switch off.')?.command,'switch off.')
  assert.equal(address('Friday close calculator')?.command,'close calculator')
  assert.equal(address('On Friday open Google.'),null)
  assert.equal(address('Wake up Justin.'), null)
  assert.equal(address('Wake up Fridaynight.'), null)
  assert.equal(address('Jarvis, daily briefing.'), null)
  assert.equal(address('Friday, systems check.'), null)
  assert.equal(address('Friday, go to sleep.', true)?.command,'go to sleep.')
})

test('a clap requires a recent spoken name', () => {
  assert.equal(isClapAfterName(1100, 1200), false)
  assert.equal(isClapAfterName(1400, 1200), true)
  assert.equal(isClapAfterName(3401, 1200), false)
})
