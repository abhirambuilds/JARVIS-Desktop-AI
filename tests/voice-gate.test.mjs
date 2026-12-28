import test from 'node:test'
import assert from 'node:assert/strict'
import {
  address,
  assistantName,
  isClapAfterName,
  isClapBeforeName,
  isSelfEcho,
  stopCommand,
  VoiceGate,
} from '../src/voice-gate.ts'

function makeSine(freq, amp, length = 320, rate = 16000) {
  const frame = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    frame[i] = amp * Math.sin((2 * Math.PI * freq * i) / rate)
  }
  return frame
}

function makeNoise(amp, seed = 1, length = 320) {
  const frame = new Float32Array(length)
  let s = seed >>> 0
  for (let i = 0; i < length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    frame[i] = ((2 * s) / 4294967296 - 1) * amp
  }
  return frame
}

function makeImpulse(peakAmp, length = 320, seed = 17) {
  const frame = new Float32Array(length)
  let s = seed >>> 0
  for (let i = 0; i < 60; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    frame[i] = ((2 * s) / 4294967296 - 1) * peakAmp * Math.exp(-i / 18)
  }
  return frame
}

function toPcm16(frames) {
  const total = frames.reduce((acc, f) => acc + f.length, 0)
  const pcm = new Int16Array(total)
  let idx = 0
  for (const frame of frames) {
    for (let i = 0; i < frame.length; i++) {
      pcm[idx++] = Math.round(Math.max(-1, Math.min(1, frame[i])) * 32767)
    }
  }
  return pcm.buffer
}

test('VoiceGate adapts upward to steady fan noise instead of locking open', () => {
  const clips = []
  const gate = new VoiceGate(clip => clips.push(clip), () => {})
  gate.calibrate()
  // Feed 4 seconds of steady fan-level noise (200 x 20ms frames).
  let now = 0
  let voicedLate = 0
  for (let i = 0; i < 200; i++) {
    const { voiced } = gate.push(makeNoise(0.018, 100 + i), now)
    if (i >= 140 && voiced) voicedLate++
    now += 20
  }
  // After ~2.8 seconds, minimum-statistics tracking should raise the floor above the steady fan.
  assert.ok(voicedLate < 5, `expected steady fan to stop triggering voiced frames, got ${voicedLate}`)
})

test('VoiceGate observeNoise raises floor from Silero-rejected clips with upper clamp', () => {
  const clips = []
  const gate = new VoiceGate(clip => clips.push(clip), () => {})
  gate.calibrate()
  const fanFrames = Array.from({ length: 40 }, (_, i) => makeNoise(0.03, 500 + i))
  const fanPcm = toPcm16(fanFrames)
  for (let i = 0; i < 12; i++) gate.observeNoise(fanPcm)
  // Noise quieter than the observed fan should stay unvoiced.
  let voicedCount = 0
  for (let i = 0; i < 20; i++) {
    if (gate.push(makeNoise(0.025, 900 + i), i * 20).voiced) voicedCount++
  }
  assert.equal(voicedCount, 0)
  // Loud speech above the adapted floor (and clamped maxFloor) should still trigger.
  const hugeNoise = toPcm16(Array.from({ length: 20 }, (_, i) => makeNoise(0.4, 700 + i)))
  for (let i = 0; i < 30; i++) gate.observeNoise(hugeNoise)
  let loudVoiced = 0
  for (let i = 0; i < 10; i++) {
    if (gate.push(makeSine(320, 0.25), 500 + i * 20).voiced) loudVoiced++
  }
  assert.ok(loudVoiced >= 5, 'floor clamp must not deafen the microphone')
})

test('VoiceGate rejects isolated keyboard clicks and preserves quiet speech and claps', () => {
  const clips = []
  const claps = []
  const gate = new VoiceGate(clip => clips.push(clip), at => claps.push(at))
  gate.calibrate()

  let now = 0
  // Feed 5 isolated soft keystrokes spaced 300ms apart.
  for (let k = 0; k < 5; k++) {
    gate.push(makeImpulse(0.06, 320, 10 + k), now)
    now += 20
    for (let s = 0; s < 14; s++) {
      gate.push(makeNoise(0.0004, 200 + k * 20 + s), now)
      now += 20
    }
  }
  assert.equal(clips.length, 0, 'isolated soft clicks must not emit speech clips')

  // Loud clap followed by silence triggers onClap and no speech clip.
  gate.push(makeImpulse(0.55, 320, 77), now)
  now += 20
  for (let s = 0; s < 8; s++) {
    gate.push(makeNoise(0.0004, 300 + s), now)
    now += 20
  }
  assert.equal(claps.length, 1, 'clap should trigger onClap')
  assert.equal(clips.length, 0, 'clap alone must not emit speech clips')

  // Quiet sustained speech (rms ~0.011) followed by silence emits one speech clip.
  for (let i = 0; i < 15; i++) {
    gate.push(makeSine(320, 0.016), now)
    now += 20
  }
  for (let s = 0; s < 16; s++) {
    gate.push(makeNoise(0.0004, 400 + s), now)
    now += 20
  }
  assert.equal(clips.length, 1, 'quiet sustained speech must emit a clip')
})

test('wake variants cover observed Jarvis and Friday pronunciations without false matches', () => {
  for (const variant of ['Jarvis', 'Jervis', 'Jarves', 'Jar vis', 'Jarvs', 'Jaarvis', 'Jarvest', 'Jarvous', 'Jarvish', 'Jarviz', 'Jharvis', 'Charvis', 'Yarvis']) {
    assert.equal(assistantName(variant), 'jarvis', variant)
    assert.deepEqual(address(`Wake up ${variant}`), { speaker: 'jarvis', command: '' })
    assert.deepEqual(address(`${variant}, wake up`), { speaker: 'jarvis', command: '' })
    assert.deepEqual(address(`${variant}, open WhatsApp`), { speaker: 'jarvis', command: 'open WhatsApp' })
  }
  for (const variant of ['Friday', 'Fri day', 'Fryday', 'Fridey', 'Fright day', 'Fraiday']) {
    assert.equal(assistantName(variant), 'friday', variant)
    assert.deepEqual(address(`Hello ${variant}`), { speaker: 'friday', command: '' })
    assert.deepEqual(address(`Hi ${variant}, close Calculator`), { speaker: 'friday', command: 'close Calculator' })
  }
  assert.deepEqual(address('Hello Jarvis'), { speaker: 'jarvis', command: '' })
  assert.deepEqual(address('make up jarvis'), { speaker: 'jarvis', command: '' })
  assert.deepEqual(address('makeup jarvis'), { speaker: 'jarvis', command: '' })
  assert.deepEqual(address('back up jarvis'), { speaker: 'jarvis', command: '' })
  assert.deepEqual(address('jarvis make up'), { speaker: 'jarvis', command: '' })
  assert.deepEqual(address('make up friday'), { speaker: 'friday', command: '' })
  assert.deepEqual(address('make up jarvis, open Calculator'), { speaker: 'jarvis', command: 'open Calculator' })
  assert.equal(address('make up your mind'), null)
  assert.equal(isClapBeforeName(1000, 2400), true)
  assert.equal(isClapBeforeName(1000, 5000), false)
  assert.equal(isClapAfterName(2800, 2400), true)
  assert.deepEqual(address('Jarvis, go to sleep'), { speaker: 'jarvis', command: 'go to sleep' })
  assert.deepEqual(address('Jarvis, halo desk'), { speaker: 'jarvis', command: 'halo desk' })
  assert.deepEqual(address('Jarvis, commands'), { speaker: 'jarvis', command: 'commands' })
  // Incidental mentions and unrelated names must stay rejected.
  assert.equal(assistantName('Justin'), null)
  assert.equal(assistantName('Service'), null)
  assert.equal(assistantName('Harvest'), null)
  assert.equal(address('See you Friday.'), null)
  assert.equal(address('Friday is a day off.'), null)
  assert.equal(address('Wake up Justin.'), null)
})

test('isSelfEcho suppresses assistant playback echo while preserving barge-in and commands', () => {
  const helpText = 'Jarvis here. Try Systems check, open Calculator, or search Google for a topic. Say go to sleep to return to standby.'
  assert.equal(isSelfEcho('standing by for your command', 'I am Jarvis. Standing by for your command.'), true)
  assert.equal(isSelfEcho('your microphone audio stays on', 'Local voice services are running. Your microphone audio stays on this device.'), true)
  assert.equal(isSelfEcho('go to sleep', helpText), true)
  assert.equal(isSelfEcho('Normal mode', 'Returning to normal mode.'), true)

  // Real spoken interruptions and distinct follow-up commands must NOT be suppressed.
  assert.equal(isSelfEcho('Stop', 'I am Jarvis. Standing by for your command.'), false)
  assert.equal(isSelfEcho('Stop speaking', 'Local voice services are running. Your microphone audio stays on this device.'), false)
  assert.equal(isSelfEcho('Jarvis, stop', helpText), false)
  assert.equal(isSelfEcho('Friday, go to sleep', helpText), false)
  assert.equal(isSelfEcho('Close Calculator', 'Opening Calculator.'), false)
  assert.equal(isSelfEcho('What time is it?', 'Opening WhatsApp.'), false)
  assert.equal(stopCommand('Jarvis, stop.', 'friday'), true)
  assert.equal(stopCommand('Stop, Jarvis.', 'jarvis'), true)
  assert.equal(stopCommand('Stop speaking, Friday.', 'friday'), true)
})
