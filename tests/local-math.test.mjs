import test from 'node:test'
import assert from 'node:assert/strict'
import { safeMathReply, unsupportedRealtimeReply } from '../src/local-math.ts'
import { normalizeSpeech } from '../src/voice-gate.ts'

test('safeMathReply computes straightforward arithmetic deterministically', () => {
  assert.equal(safeMathReply('What is 2.5 + 1?'), '2.5 + 1 equals 3.5.')
  assert.equal(safeMathReply('What is 2.5 plus 1?'), '2.5 + 1 equals 3.5.')
  assert.equal(safeMathReply('Calculate 15 * 8'), '15 * 8 equals 120.')
  assert.equal(safeMathReply('What is (4 + 6) / 2?'), '(4 + 6) / 2 equals 5.')
  assert.equal(safeMathReply('What is 12 percent of 250?'), '(12 / 100) * 250 equals 30.')
  assert.equal(safeMathReply('15% of 200'), '(15 / 100) * 200 equals 30.')
  assert.equal(safeMathReply('What is 2 raised to the power of 10?'), '2 ^ 10 equals 1024.')
  assert.equal(safeMathReply('9 squared'), '(9 ^ 2) equals 81.')
  assert.equal(safeMathReply('3 cubed'), '(3 ^ 3) equals 27.')
  assert.equal(safeMathReply('What is the square root of 144?'), 'The square root of 144 is 12.')
  assert.equal(safeMathReply('17 mod 5'), '17 % 5 equals 2.')
  assert.equal(safeMathReply('10 divided by 0'), 'Division by zero is undefined.')
  assert.equal(safeMathReply('-5 + 12'), '-5 + 12 equals 7.')
})

test('safeMathReply rejects unsafe code, huge exponents, and non-math prose', () => {
  for (const input of [
    'process.exit(1)',
    'globalThis.alert(1)',
    '2 ^ 9999',
    '((1 + 2)',
    'What is 42?',
    'Open Calculator',
    'Search Google for 2 + 2',
    'Why does the moon have phases?',
  ]) {
    assert.equal(safeMathReply(input), null, input)
  }
})

test('unsupportedRealtimeReply admits missing live internet data without hijacking searches', () => {
  for (const q of [
    'What is the weather today?',
    'What is the current weather in Hyderabad?',
    "What is today's news?",
    'What is the latest news?',
    'What is the stock price of Apple?',
    'What is the live score?',
    'Who won the match yesterday?',
    'How is the traffic right now?',
  ]) {
    assert.match(unsupportedRealtimeReply(normalizeSpeech(q)) ?? '', /live internet data/i, q)
  }
  for (const q of [
    'Search Google for weather today',
    'Open Google',
    'Why does the moon have phases?',
    'Explain how weather works',
  ]) {
    assert.equal(unsupportedRealtimeReply(normalizeSpeech(q)), null, q)
  }
})
