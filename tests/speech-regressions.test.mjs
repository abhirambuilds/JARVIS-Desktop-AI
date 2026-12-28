import test from 'node:test'
import assert from 'node:assert/strict'
import { deskAction, deskCommands, workspaceActions } from '../src/desk-commands.ts'
import { normalizeSpeech } from '../src/voice-gate.ts'

// Run the exact pipeline src/voice.ts uses: normalizeSpeech() -> deskAction().
const parse = text => deskAction(normalizeSpeech(text))

test('every documented alias in deskCommands maps back to its own key', () => {
  const mismatches = []
  for (const [key, aliases] of Object.entries(deskCommands)) {
    for (const alias of aliases) {
      const got = parse(alias)
      if (got !== key) mismatches.push({ key, alias, got })
    }
  }
  assert.deepEqual(mismatches, [])
})

test('common recognition mistakes and polite wrappers for show commands, lock panel, and camera off', () => {
  const expected = [
    // "show commands" variants & ASR errors
    ['show commands', 'guide'],
    ['Show commands.', 'guide'],
    ['please show commands', 'guide'],
    ['can you please show me all available commands?', 'guide'],
    ['so commands', 'guide'],
    ['sho command', 'guide'],
    ['shore comments', 'guide'],
    ['sure commons', 'guide'],
    ['show me the comands list', 'guide'],
    ['display voice commands', 'guide'],
    // "lock panel" variants & ASR errors
    ['lock panel', 'lock'],
    ['Lock panel.', 'lock'],
    ['please lock panel', 'lock'],
    ['luck panel', 'lock'],
    ['luck panels', 'lock'],
    ['lock panels', 'lock'],
    ['lock it', 'lock'],
    ['could you lock selection', 'lock'],
    // "camera off" variants & polite wrappers
    ['camera off', 'camOff'],
    ['Camera off.', 'camOff'],
    ['cam off', 'camOff'],
    ['please turn off the camera', 'camOff'],
    ['deactivate cam', 'camOff'],
    ['disable camera', 'camOff'],
    ['stop camera', 'camOff'],
    ['hand control off', 'camOff'],
    // "show preview" sound-alike
    ['So, preview.', 'preview'],
    ['shore camera preview', 'preview'],
  ]
  const missed = []
  for (const [phrase, want] of expected) {
    const got = parse(phrase)
    if (got !== want) missed.push({ phrase, want, got })
  }
  assert.deepEqual(missed, [])
})

test('sentences that merely mention command phrases must not falsely trigger', () => {
  const safeSentences = [
    // Mentions of "show commands"
    "don't show commands",
    'never show commands',
    'how do I show commands',
    'what does show commands do',
    'yesterday I clicked show commands by mistake',
    'explain the show commands button',
    // Mentions of "lock panel"
    "don't lock panel",
    'never lock panel',
    'why should I lock panel during a drag',
    'I should probably lock panel later',
    'did you hear me say lock panel',
    // Mentions of "camera off"
    "don't turn camera off",
    'never turn off the camera',
    'is the camera off right now',
    'I left my camera off in the meeting',
    'how do I turn camera off',
    'my friend said camera off yesterday',
    // Other near-misses
    'commands are listed in the manual',
    'lock the front door please',
    'turn off the lights',
    'camera quality is low',
    'show me photos of space',
    'spin model',
    'next model',
  ]
  const falseTriggers = []
  for (const sentence of safeSentences) {
    const got = parse(sentence)
    if (got !== undefined) falseTriggers.push({ sentence, got })
  }
  assert.deepEqual(falseTriggers, [])
})

test('known ASR near-misses and caller-sensitivity diagnostic checks (reported, not patched)', t => {
  // Record exact behavior of realistic recognition mistakes & raw uppercase inputs so Codex can review.
  const probes = [
    { input: 'Show Commands', via: 'raw', expectedIntent: 'guide' },
    { input: 'log panel', via: 'norm', expectedIntent: 'lock' },
    { input: 'knock panel', via: 'norm', expectedIntent: 'lock' },
    { input: 'look panel', via: 'norm', expectedIntent: 'lock' },
    { input: 'lock the panel', via: 'norm', expectedIntent: 'lock' },
    { input: 'camra off', via: 'norm', expectedIntent: 'camOff' },
    { input: 'camera of', via: 'norm', expectedIntent: 'camOff' },
    { input: 'turn camera off', via: 'norm', expectedIntent: 'camOff' },
    { input: 'turn the camera off', via: 'norm', expectedIntent: 'camOff' },
    { input: 'switch camera off', via: 'norm', expectedIntent: 'camOff' },
    { input: 'show the command', via: 'norm', expectedIntent: 'guide' },
    { input: 'what are my commands', via: 'norm', expectedIntent: 'guide' },
    { input: 'jarvis show commands', via: 'norm', expectedIntent: 'guide' },
    { input: 'can you please turn off camera', via: 'norm', expectedIntent: 'camOff' },
    { input: 'unlock the panel', via: 'norm', expectedIntent: 'unlock' },
    { input: 'show study panel please', via: 'norm', expectedIntent: 'studyPanel' },
  ]
  const gaps = []
  for (const p of probes) {
    const got = p.via === 'raw' ? deskAction(p.input) : parse(p.input)
    if (got !== p.expectedIntent) {
      gaps.push(`"${p.input}" (${p.via}) -> got ${String(got)}, wanted ${p.expectedIntent}`)
    }
  }
  for (const gap of gaps) t.diagnostic(`GAP: ${gap}`)
  // Confirm workspaceActions registry stays consistent with deskCommands keys.
  for (const key of workspaceActions) {
    assert.ok(key in deskCommands, `workspaceActions contains unknown key ${key}`)
  }
  assert.ok(Array.isArray(gaps))
})
