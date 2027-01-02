import test from 'node:test'
import assert from 'node:assert/strict'
import {address, assistantName, stopCommand, VoiceGate} from '../src/voice-gate.ts'

test('Prompt 012: wake consistency across both agents and casual negatives', () => {
  const positives = [
    ['Jarvis, open Calculator', 'jarvis', 'open Calculator'],
    ['Friday, open Calculator', 'friday', 'open Calculator'],
    ['Wake up Jarvis, search Google for solar energy.', 'jarvis', 'search Google for solar energy.'],
    ['Wake up Friday, search Google for solar energy.', 'friday', 'search Google for solar energy.'],
    ['Jarvis wake up', 'jarvis', ''],
    ['Friday wake up', 'friday', ''],
    ['Hey Jervis, what time is it?', 'jarvis', 'what time is it?'],
    ['Hey Fri day, daily briefing', 'friday', 'daily briefing'],
    ['Jarvis ji, show commands', 'jarvis', 'show commands'],
  ]
  for (const [text, speaker, command] of positives) {
    assert.deepEqual(address(text), {speaker, command}, text)
  }
  const negatives = [
    'Friday was a really long week',
    'I will submit it on Friday morning',
    'Wake up Justin',
    'Let us talk about Friday night',
    'My friend knows Jarvis from the movie',
  ]
  for (const text of negatives) {
    assert.equal(address(text), null, `Unexpected standby wake: ${text}`)
  }
  assert.equal(assistantName('Jarvis Jarvis'), 'jarvis')
  assert.equal(assistantName('Friday Friday'), 'friday')
  assert.equal(stopCommand('Jarvis, stop speaking', 'friday'), true)
  assert.equal(stopCommand('Friday, stop now', 'jarvis'), true)
})

test('Prompt 014: hesitant mid-sentence pause stays one utterance without cutting words', () => {
  const clips = []
  let t = 0
  const gate = new VoiceGate(clip => clips.push(clip), () => {})
  const feed = (count, voiced) => {
    for (let i = 0; i < count; i++) {
      // Realistic syllable-modulated speech envelope (peak-to-valley > 3x, distinct from a steady fan).
      const env = voiced ? (i % 8 < 2 ? 0.012 : 0.055) : 0
      const frame = Float32Array.from({length: 320}, (_, j) => env * Math.sin(j * 0.14))
      gate.push(frame, t += 20)
    }
  }
  // 60 voiced frames (1.2 s) -> 360 ms hesitation pause (18 silent frames) -> 15 voiced frames -> end.
  feed(60, true)
  feed(18, false)
  assert.equal(clips.length, 0, 'Hesitation pause inside medium utterance must not split')
  feed(15, true)
  feed(25, false)
  assert.equal(clips.length, 1, 'Resumed hesitant phrase must emit exactly once')

  // Short crisp command emits promptly after 13 silent frames (260 ms).
  feed(15, true)
  feed(14, false)
  assert.equal(clips.length, 2, 'Short command must finish promptly after brief tail')
})
