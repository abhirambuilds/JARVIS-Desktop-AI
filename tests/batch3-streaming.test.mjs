import test from 'node:test'
import assert from 'node:assert/strict'
import {isSpeakableStreamText, speechPrefix, splitSpeechSegments} from '../src/speech-chunks.ts'
import {stopCommand} from '../src/voice-gate.ts'
import {clockReply} from '../src/clock.ts'
import {convertUnits} from '../src/conversions.ts'
import {safeMathReply} from '../src/local-math.ts'

test('Prompt 022/028: chunker preserves abbreviations, decimals, operators and rejects JSON/code', () => {
  assert.equal(isSpeakableStreamText('{"tool":"close","target":"Chrome"}'), false)
  assert.equal(isSpeakableStreamText('[{"id":1}]'), false)
  assert.equal(isSpeakableStreamText('```python\nprint(1)\n```'), false)
  assert.equal(isSpeakableStreamText('The voltage across R is 5.2 volts.'), true)

  // Must not split right after abbreviations ("Dr.", "e.g.").
  const dr = speechPrefix('According to Dr. Smith, the voltage rises quickly.', true)
  assert.ok(!/Dr\.\s*$/.test(dr), `Split inside abbreviation: ${JSON.stringify(dr)}`)
  const eg = speechPrefix('Use a passive component e.g. a resistor or capacitor.', true)
  assert.ok(!/e\.g\.\s*$/.test(eg), `Split inside abbreviation: ${JSON.stringify(eg)}`)

  // Must not split inside decimal values or dangling math operator.
  assert.equal(speechPrefix('Compute pi to equal 3.14159', true).endsWith('3.'), false)
  assert.equal(speechPrefix('The ratio equals 12 +', true), '')

  // Long answer round-trips without losing or duplicating clauses.
  const longText = 'A capacitor stores energy in an electric field between two conductive plates. ' +
    'For example, Dr. Faraday studied dielectric materials in detail. ' +
    'When the voltage across the plates is 3.14 volts, stored energy equals one half C V squared.'
  const parts = splitSpeechSegments(longText, 95)
  assert.ok(parts.length >= 2)
  assert.equal(parts.join(' ').replace(/\s+/g, ' ').trim(), longText.replace(/\s+/g, ' ').trim())
})

test('Prompt 021: stop preserves stopwatch/timer commands and stops either assistant', () => {
  assert.equal(stopCommand('Jarvis, stop', 'friday'), true)
  assert.equal(stopCommand('Friday stop speaking', 'jarvis'), true)
  assert.equal(stopCommand('Stop speaking', 'jarvis'), true)
  assert.equal(stopCommand('Be quiet', 'friday'), true)
  assert.equal(stopCommand('stop stopwatch', 'jarvis'), false)
  assert.equal(stopCommand('stop timer', 'friday'), false)
  assert.equal(stopCommand('stop the print simulation', 'jarvis'), false)
})

test('Prompt 026: deterministic clock, leap day, midnight rollover, units and math', () => {
  const leap = new Date(2028, 1, 28, 23, 59, 0) // Feb 28, 2028 23:59 local
  assert.match(clockReply('what is tomorrow date', leap) || '', /February 29, 2028/)
  const afterMidnight = new Date(2028, 1, 29, 0, 1, 0)
  assert.match(clockReply('what is today date', afterMidnight) || '', /February 29, 2028/)
  assert.match(clockReply('what is yesterday date', afterMidnight) || '', /February 28, 2028/)
  assert.match(convertUnits('convert 5 miles to km') || '', /8\.04|8\.05/)
  assert.match(safeMathReply('what is 125 * 8') || '', /1000/)
  assert.equal(safeMathReply('__import__("os").system("whoami")'), null)
})
