import test from 'node:test'
import assert from 'node:assert/strict'
import {deskAction, deskCommands} from '../src/desk-commands.ts'
import {address, assistantName, isSelfEcho, normalizeSpeech, stopCommand} from '../src/voice-gate.ts'
import {clockReply} from '../src/clock.ts'

const parse = text => deskAction(text)

// Comprehensive 220+ case text-level speech & command regression corpus.
// NOTE: Measures deterministic text parsing & routing accuracy ONLY — NOT live microphone accuracy.
const DESK_POSITIVE = [
  // Guide & tabs (exact, polite, wake-prefixed, ASR sound-alikes)
  ['show commands', 'guide'],
  ['Show Commands', 'guide'],
  ['please show commands', 'guide'],
  ['can you show commands please', 'guide'],
  ['could you please show me all available commands', 'guide'],
  ['would you display commands', 'guide'],
  ['jarvis show commands', 'guide'],
  ['friday, show commands', 'guide'],
  ['hey jarvis show me the commands', 'guide'],
  ['ok friday list commands', 'guide'],
  ['so commands', 'guide'],
  ['sho command', 'guide'],
  ['shore comments', 'guide'],
  ['sure commons', 'guide'],
  ['showed comands', 'guide'],
  ['show me com mands', 'guide'],
  ['what are my commands', 'guide'],
  ['voice commands', 'guide'],
  ['command center', 'guide'],
  ['show options', 'guide'],
  ['hide commands', 'dismiss'],
  ['jarvis hide commands', 'dismiss'],
  ['close command list', 'dismiss'],
  ['dismiss commands', 'dismiss'],
  ['show app commands', 'apps'],
  ['jarvis app commands', 'apps'],
  ['show apps', 'apps'],
  ['show task commands', 'tasks'],
  ['show tasks', 'tasks'],
  ['show halo commands', 'tools'],
  ['show gesture commands', 'tools'],
  // Halo & normal mode
  ['activate halo desk', 'halo'],
  ['Activate Halo Desk.', 'halo'],
  ['activate holo desk', 'halo'],
  ['activate hollow desk', 'halo'],
  ['activate hallow desk', 'halo'],
  ['activate hello desk', 'halo'],
  ['activate entity mode', 'halo'],
  ['just activate holo mode', 'halo'],
  ['please open halo desk', 'halo'],
  ['can you start halo mode', 'halo'],
  ['switch to entity mode', 'halo'],
  ['normal mode', 'normal'],
  ['desktop mode', 'normal'],
  ['return to normal mode', 'normal'],
  ['exit halo desk', 'normal'],
  ['close halo desk', 'normal'],
  ['deactivate entity mode', 'normal'],
  ['switch to desktop mode', 'normal'],
  // Camera on/off vs preview
  ['activate cam', 'camOn'],
  ['activate camera', 'camOn'],
  ['open camera', 'camOn'],
  ['turn on the camera', 'camOn'],
  ['enable hand control', 'camOn'],
  ['camera off', 'camOff'],
  ['cam off', 'camOff'],
  ['camera of', 'camOff'],
  ['camra off', 'camOff'],
  ['turn camera off', 'camOff'],
  ['turn the camera off', 'camOff'],
  ['switch camera off', 'camOff'],
  ['please turn off the camera', 'camOff'],
  ['close camera', 'camOff'],
  ['stop camera', 'camOff'],
  ['hand control off', 'camOff'],
  ['hide preview', 'noPreview'],
  ['hide camera preview', 'noPreview'],
  ['show preview', 'preview'],
  ['So, preview.', 'preview'],
  ['sho preview', 'preview'],
  ['shore camera preview', 'preview'],
  ['sure the camera preview', 'preview'],
  ['retry camera', 'retry'],
  ['restart camera', 'retry'],
  // Phase 07 workspace controls
  ['show study panel', 'studyPanel'],
  ['open study panel please', 'studyPanel'],
  ['select entity', 'corePanel'],
  ['select core', 'corePanel'],
  ['lock panel', 'lock'],
  ['lock the panel', 'lock'],
  ['log panel', 'lock'],
  ['luck panel', 'lock'],
  ['luck panels', 'lock'],
  ['knock panel', 'lock'],
  ['look panel', 'lock'],
  ['lock it', 'lock'],
  ['unlock panel', 'unlock'],
  ['unlock the panel', 'unlock'],
  ['unlock selection', 'unlock'],
  ['snap left', 'snapLeft'],
  ['dock left', 'snapLeft'],
  ['snap right', 'snapRight'],
  ['dock right', 'snapRight'],
  ['center panel', 'center'],
  ['centre panel', 'center'],
  ['calibrate reach', 'calibrate'],
  ['calibrate hands', 'calibrate'],
  ['right hand', 'rightHand'],
  ['use right hand', 'rightHand'],
  ['left hand', 'leftHand'],
  ['use left hand', 'leftHand'],
  ['pause gestures', 'pauseHands'],
  ['resume gestures', 'resumeHands'],
  ['reset layout', 'resetLayout'],
  ['reset workspace', 'resetLayout'],
  ['close panels', 'clearPanels'],
  ['hide panels', 'clearPanels'],
  // Phase 08–10 workspace actions
  ['train gestures', 'trainer'],
  ['open gesture training', 'trainer'],
  ['open model library', 'modelPanel'],
  ['show model library', 'modelPanel'],
  ['sample part', 'samplePart'],
  ['next part', 'nextPart'],
  ['rotate left', 'turnLeft'],
  ['rotate right', 'turnRight'],
  ['reset model', 'resetPart'],
  ['preview print', 'printPreview'],
  ['print preview', 'printPreview'],
  ['start simulation', 'simulate'],
  ['cancel print', 'cancelPrint'],
  ['cancel simulation', 'cancelPrint'],
  ['study screen', 'screen'],
  ['select problem', 'screen'],
  ['explain my screen', 'screen'],
  // Lifecycle
  ['skip opening', 'skip'],
  ['skip intro', 'skip'],
  ['background mode', 'hide'],
  ['hide jarvis', 'hide'],
  ['mute microphone', 'mute'],
  ['mute mike', 'mute'],
]

const DESK_NEGATIVE = [
  // Negations
  "don't show commands",
  'do not activate halo desk',
  'never activate cam',
  "don't turn camera off",
  'do not lock panel',
  "don't unlock panel",
  'never hide preview',
  "don't start simulation",
  "don't mute mic",
  // Meta-questions
  'how do I show commands',
  'what does lock panel do',
  'how do I turn camera off',
  'how can I activate halo desk',
  'explain the show commands button',
  'why should I calibrate reach',
  'what is camera off mode',
  // Unrelated conversation & similar-sounding words
  'commands are listed in chapter two',
  'the lock on the door is broken',
  'camera quality looks great today',
  'please turn off the bedroom lights',
  'I left my webcam off during the call',
  'did you hear me say show commands',
  'yesterday I clicked lock panel by accident',
  'my friend said camera off yesterday',
  'look at the panel outside',
  'knock on the door please',
  'we had a good luck charm today',
  'show me photos of mountains',
  'open the window for fresh air',
  'rotate the table clockwise',
  'the train arrives at five thirty',
  'let us study the screen later',
  'can you explain ohms law',
  'what is time complexity',
  'search google for today date',
  'remember to buy milk tomorrow',
  'spin model',
  'wireframe mode',
  'next model',
  'freeze model',
  // Sensitive fuzzy rejection: near-misses must NOT trigger camera on
  'activate ham',
  'activate lamb',
  'activate plan',
  'open caramel',
]

const WAKE_POSITIVE = [
  ['Jarvis', 'jarvis'],
  ['jervis', 'jarvis'],
  ['jarves', 'jarvis'],
  ['jar vis', 'jarvis'],
  ['jarvish', 'jarvis'],
  ['jarviz', 'jarvis'],
  ['yarvis', 'jarvis'],
  ['jarvis jarvis', 'jarvis'],
  ['Friday', 'friday'],
  ['fri day', 'friday'],
  ['fryday', 'friday'],
  ['fridey', 'friday'],
  ['fraiday', 'friday'],
]

const WAKE_ADDRESS_POSITIVE = [
  ['Wake up Jarvis', 'jarvis', ''],
  ['make up jarvis', 'jarvis', ''],
  ['makeup jarvis', 'jarvis', ''],
  ['okay jarvis open calculator', 'jarvis', 'open calculator'],
  ['ok friday what time is it', 'friday', 'what time is it'],
  ['Jarvis ji, open Notepad', 'jarvis', 'open Notepad'],
  ['Hey Friday, search Google for 555 timer', 'friday', 'search Google for 555 timer'],
  ['Jarvis, systems check', 'jarvis', 'systems check'],
  ['Friday, daily briefing', 'friday', 'daily briefing'],
  ['Jarvis, wake up. Open WhatsApp', 'jarvis', 'Open WhatsApp'],
]

const WAKE_NEGATIVE = [
  'I watched a movie about Jarvis last night',
  'Tomorrow is Friday and we have a lab exam',
  'My friend Jervis lives in Chennai',
  'Good Friday holiday is next month',
  'Jarvis is a cool name',
  'Friday night dinner sounds good',
]

const STOP_CASES = [
  ['stop', true],
  ['Jarvis stop', true],
  ['Friday, stop', true],
  ['stop speaking', true],
  ['be quiet', true],
  ["that's enough", true],
  ['thats enough', true],
  ['stop Jarvis please', true],
  ['stop Friday', true],
  ['please stop speaking', true],
  ['bus stop near college', false],
  ['do not stop learning', false],
  ['what is a stop bit in UART', false],
  ['explain emergency stop circuit', false],
]

const CLOCK_VARIANTS = [
  ['what time is it', true],
  ['what is todays date', true],
  ['what is today is day', true],
  ['whats today s date right now', true],
  ['what weekday is it today', true],
  ['what month and year is it', true],
  ['what is tomorrow s date', true],
  ['what was yesterday s date', true],
  ['what is time complexity', false],
  ['search for todays date', false],
  ['who won the match today', false],
  ['update the schedule for tomorrow', false],
]

test('200+ speech corpus: desk commands, wake names, stops, clock variants, and negative safety', t => {
  const fixed = new Date(2026, 11, 28, 12, 0, 0)
  let total = 0
  const failures = []
  let falsePositives = 0

  for (const [text, expected] of DESK_POSITIVE) {
    total++
    const got = parse(text)
    if (got !== expected) failures.push(`DESK+ "${text}" -> ${got} (want ${expected})`)
  }
  for (const text of DESK_NEGATIVE) {
    total++
    const got = parse(text)
    if (got !== undefined) {
      falsePositives++
      failures.push(`DESK- "${text}" -> ${got} (want undefined)`)
    }
  }
  for (const [text, expected] of WAKE_POSITIVE) {
    total++
    const got = assistantName(text)
    if (got !== expected) failures.push(`WAKE+ "${text}" -> ${got} (want ${expected})`)
  }
  for (const [text, speaker, cmd] of WAKE_ADDRESS_POSITIVE) {
    total++
    const got = address(text, false)
    if (!got || got.speaker !== speaker || got.command !== cmd) {
      failures.push(`ADDR+ "${text}" -> ${JSON.stringify(got)} (want ${speaker}/${cmd})`)
    }
  }
  for (const text of WAKE_NEGATIVE) {
    total++
    const got = address(text, false)
    if (got !== null) {
      falsePositives++
      failures.push(`ADDR- "${text}" -> ${JSON.stringify(got)} (want null)`)
    }
  }
  for (const [text, expected] of STOP_CASES) {
    total++
    const got = stopCommand(text, 'jarvis')
    if (got !== expected) {
      if (expected === false) falsePositives++
      failures.push(`STOP "${text}" -> ${got} (want ${expected})`)
    }
  }
  for (const [text, shouldMatch] of CLOCK_VARIANTS) {
    total++
    const got = Boolean(clockReply(normalizeSpeech(text), fixed))
    if (got !== shouldMatch) {
      if (!shouldMatch) falsePositives++
      failures.push(`CLOCK "${text}" -> ${got} (want ${shouldMatch})`)
    }
  }

  // Self-echo cases during playback
  const echoCases = [
    ['standing by for your command', 'I am Jarvis. Standing by for your command.', true],
    ['today is monday december', 'Today is Monday, December 28, 2026.', true],
    ['Jarvis stop', 'I am Jarvis. Standing by for your command.', false],
    ['open Calculator', 'Opening WhatsApp.', false],
  ]
  for (const [heard, spoken, expected] of echoCases) {
    total++
    const got = isSelfEcho(heard, spoken)
    if (got !== expected) failures.push(`ECHO "${heard}" -> ${got} (want ${expected})`)
  }

  // Dictation number/punctuation preservation
  const addrNum = address('Hey Friday, search Google for 555 timer IC pinout 3.3V', true)
  total++
  if (addrNum?.command !== 'search Google for 555 timer IC pinout 3.3V') {
    failures.push(`DICTATION number preservation failed: ${JSON.stringify(addrNum)}`)
  }

  assert.ok(total >= 200, `expected >= 200 cases, got ${total}`)
  t.diagnostic(`CORPUS_CASES=${total} FALSE_POSITIVES=${falsePositives} FAILURES=${failures.length}`)
  assert.deepEqual(failures, [])
})
