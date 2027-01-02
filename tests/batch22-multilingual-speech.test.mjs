import test from 'node:test'
import assert from 'node:assert/strict'
import { detectTurnLanguage } from '../src/i18n/lang-detect.ts'
import { detectMultilingualAddress, isMultilingualStop, normalizeUnicodeSpeech, parseMultilingualIntent } from '../src/i18n/multilingual-commands.ts'
import { PersonalVocabulary } from '../src/i18n/vocabulary.ts'
import { LanguagePackManager } from '../src/i18n/pack-manager.ts'
import { MultilingualDictation } from '../src/i18n/dictation.ts'

// Held-out corpus: 30+ commands & 20+ negatives per language (EN, TE, TA = 150+ cases).
const POSITIVES = [
  // EN (30)
  ['Jarvis, open Calculator', 'open'], ['Friday, open Notepad', 'open'], ['Open Chrome', 'open'],
  ['Open YouTube', 'open'], ['Open WhatsApp', 'open'], ['Open Gmail', 'open'],
  ['Close it', 'close_ref'], ['Scroll down a bit', 'scroll'], ['Scroll up', 'scroll'],
  ['Show commands', 'show_commands'], ['What is on my screen?', 'screen_describe'], ['Explain this line', 'explain_ref'],
  ['Explain it more simply', 'explain_ref'], ['Show me where to click', 'guide_click'], ['Stop looking at my screen', 'stop_sharing'],
  ['Search Google for electric vehicles', 'search'], ['Search YouTube for induction motors', 'search'], ['Search the same thing on YouTube', 'search'],
  ['Search Google for ohm law', 'search'], ['Search YouTube for python', 'search'], ['Search Google for solar energy', 'search'],
  ['Jarvis, open WhatsApp', 'open'], ['Friday, open Gmail', 'open'], ['Jarvis, close it', 'close_ref'],
  ['Friday, scroll down', 'scroll'], ['Jarvis, explain this line', 'explain_ref'], ['Friday, show commands', 'show_commands'],
  ['Jarvis, stop looking at my screen', 'stop_sharing'], ['Friday, explain it more simply', 'explain_ref'], ['Jarvis, show me where to click', 'guide_click'],
  // TE + Romanized (30)
  ['కాలిక్యులేటర్ తెరువు', 'open'], ['జార్విస్, కాలిక్యులేటర్ తెరువు', 'open'], ['ఫ్రైడే, నోట్‌ప్యాడ్ తెరువు', 'open'],
  ['వాట్సాప్ తెరువు', 'open'], ['క్రోమ్ తెరువు', 'open'], ['యూట్యూబ్ తెరువు', 'open'],
  ['జీమెయిల్ తెరువు', 'open'], ['దాన్ని మూసేయి', 'close_ref'], ['కొంచెం కిందికి స్క్రోల్ చేయి', 'scroll'],
  ['పైకి స్క్రోల్ చేయి', 'scroll'], ['కమాండ్లు చూపించు', 'show_commands'], ['నా స్క్రీన్ మీద ఏముంది?', 'screen_describe'],
  ['ఈ లైన్ అర్థం చెప్పు', 'explain_ref'], ['ఇంకా సులభంగా చెప్పు', 'explain_ref'], ['ఎక్కడ క్లిక్ చేయాలో చూపించు', 'guide_click'],
  ['నా స్క్రీన్ చూడటం ఆపు', 'stop_sharing'], ['గూగుల్‌లో ఎలక్ట్రిక్ వాహనాల గురించి వెతుకు', 'search'], ['యూట్యూబ్‌లో మోటార్లు గురించి వెతుకు', 'search'],
  ['అదే విషయం యూట్యూబ్‌లో వెతుకు', 'search'], ['అదే విషయం గూగుల్‌లో వెతుకు', 'search'], ['Jarvis, calculator open cheyyi', 'open'],
  ['Friday, whatsapp open cheyyi', 'open'], ['notepad open cheyyi', 'open'], ['daanni mooseyi', 'close_ref'],
  ['kindiki scroll cheyyi', 'scroll'], ['paiki scroll cheyyi', 'scroll'], ['ee line explain cheyyi', 'explain_ref'],
  ['జార్విస్, యూట్యూబ్ తెరువు', 'open'], ['ఫ్రైడే, క్రోమ్ తెరువు', 'open'], ['జార్విస్, కమాండ్లు చూపించు', 'show_commands'],
  // TA + Romanized (30)
  ['கால்குலேட்டரைத் திற', 'open'], ['ஜார்விஸ், கால்குலேட்டரைத் திற', 'open'], ['ஃபிரைடே, நோட்பேட் திற', 'open'],
  ['வாட்ஸ்அப் திற', 'open'], ['குரோம் திற', 'open'], ['யூடியூப் திற', 'open'],
  ['ஜிமெயில் திற', 'open'], ['அதை மூடு', 'close_ref'], ['கொஞ்சம் கீழே ஸ்க்ரோல் செய்', 'scroll'],
  ['மேலே ஸ்க்ரோல் செய்', 'scroll'], ['கட்டளைகளைக் காட்டு', 'show_commands'], ['என் திரையில் என்ன இருக்கிறது?', 'screen_describe'],
  ['இந்த வரியை விளக்கு', 'explain_ref'], ['இன்னும் எளிதாகச் சொல்', 'explain_ref'], ['எங்கே கிளிக் செய்ய வேண்டும் என்று காட்டு', 'guide_click'],
  ['என் திரையைப் பார்ப்பதை நிறுத்து', 'stop_sharing'], ['கூகுளில் மின்சார வாகனங்களைப் பற்றித் தேடு', 'search'], ['யூடியூபில் மின்சார வாகனங்களைப் பற்றித் தேடு', 'search'],
  ['அதையே யூடியூபில் தேடு', 'search'], ['அதையே கூகுளில் தேடு', 'search'], ['Friday, indha line-a explain pannu', 'explain_ref'],
  ['adha moodu', 'close_ref'], ['keela scroll pannu', 'scroll'], ['mela scroll pannu', 'scroll'],
  ['கட்டளைகளை காட்டு', 'show_commands'], ['இன்னும் எளிதாக சொல்', 'explain_ref'], ['ஜார்விஸ், அதை மூடு', 'close_ref'],
  ['ஃபிரைடே, வாட்ஸ்அப் திற', 'open'], ['ஜார்விஸ், என் திரையில் என்ன இருக்கிறது?', 'screen_describe'], ['ஃபிரைடே, கால்குலேட்டரைத் திற', 'open'],
]

const NEGATIVES = [
  // EN (20)
  "Don't open Calculator", "Do not close it", "Never search Google for passwords", "Stop don't open Chrome",
  'Friday is my favorite day of the week', 'My friend watched a video', 'The stopwatch is running', 'I love cooking rice',
  'Open nothing today', 'Can cats swim?', 'What is Newton second law?', 'Tell me a story about stars',
  'Explain gravity', 'Weather is nice today', 'Read page five silently', 'Check the battery',
  'Turn off the heater', 'Good morning everyone', 'How are you doing?', 'Let us start the meeting',
  // TE (20)
  'కాలిక్యులేటర్ తెరవొద్దు', 'దాన్ని మూయొద్దు', 'వద్దు, పంపొద్దు', 'నాకు ఈరోజు సెలవు',
  'వర్షం పడుతోంది', 'మీరు ఎలా ఉన్నారు?', 'భోజనం చేశారా?', 'పరీక్ష ఎప్పుడు?',
  'సిలబస్ బాగా ఉంది', 'నా స్నేహితుడు వచ్చాడు', 'పాఠం అర్థమైంది', 'గడియారం పని చేస్తోంది',
  'కొత్త పుస్తకం కొన్నాను', 'సాయంత్రం కలుద్దాం', 'టిఫిన్ అయిపోయింది', 'కాలేజీకి వెళ్తున్నాను',
  'మంచి రోజు', 'వెళ్తున్నాను', 'ధన్యవాదాలు', 'శుభోదయం',
  // TA (20)
  'கால்குலேட்டரைத் திறக்காதே', 'அதை மூடாதே', 'வேண்டாம், அனுப்பாதே', 'இன்று மழை பெய்கிறது',
  'நீங்கள் எப்படி இருக்கிறீர்கள்?', 'சாப்பிட்டீர்களா?', 'தேர்வு எப்போது?', 'நண்பன் வந்தான்',
  'புத்தகம் நன்றாக உள்ளது', 'பாடம் புரிந்தது', 'கடிகாரம் ஓடுகிறது', 'மாலை சந்திப்போம்',
  'கல்லூரிக்குச் செல்கிறேன்', 'நல்ல நாள்', 'நன்றி', 'காலை வணக்கம்',
  'வகுப்பு முடிந்தது', 'நேரம் ஆகிவிட்டது', 'இசை கேட்கிறேன்', 'கதை சொல்லுங்கள்',
]

test('211/215/216/217: 90 positives & 60 negatives across EN/TE/TA (zero false positives)', () => {
  assert.ok(POSITIVES.length >= 90)
  assert.ok(NEGATIVES.length >= 60)
  // Native script preserved without collapsing to empty string.
  assert.ok(normalizeUnicodeSpeech('తెలుగు 10 μF').includes('తెలుగు'))
  assert.ok(normalizeUnicodeSpeech('தமிழ் 5 kΩ').includes('தமிழ்'))
  assert.equal(detectMultilingualAddress('జార్విస్, మేలుకో')?.speaker, 'jarvis')
  assert.equal(detectMultilingualAddress('ஃபிரைடே, நிறுத்து')?.speaker, 'friday')
  assert.equal(isMultilingualStop('ఆపు').isStop, true)
  assert.equal(isMultilingualStop('நிறுத்து').isStop, true)
  assert.equal(isMultilingualStop('stopwatch').isStop, false)
  assert.equal(isMultilingualStop('వద్దు, పంపొద్దు').isRefusal, true)
  assert.equal(isMultilingualStop('வேண்டாம், அனுப்பாதே').isRefusal, true)

  for (const [utterance, expectedKind] of POSITIVES) {
    const parsed = parseMultilingualIntent(utterance)
    assert.equal(parsed?.kind, expectedKind, `Missed positive: "${utterance}" -> ${JSON.stringify(parsed)}`)
  }
  for (const neg of NEGATIVES) {
    const parsed = parseMultilingualIntent(neg)
    assert.equal(parsed, null, `False positive on negative: "${neg}" -> ${JSON.stringify(parsed)}`)
  }
})

test('213/214/218/219: detection continuity, personal vocab, pack manager & isolated dictation', () => {
  assert.equal(detectTurnLanguage('YouTube', { inputLocale: 'auto', lockInputLanguage: false, recentLocale: 'te-IN' }).locale, 'te-IN')
  assert.equal(detectTurnLanguage('Gmail', { inputLocale: 'auto', lockInputLanguage: false, recentLocale: 'ta-IN' }).locale, 'ta-IN')
  assert.equal(detectTurnLanguage('hello', { inputLocale: 'te-IN', lockInputLanguage: true, recentLocale: 'en-IN' }).locale, 'te-IN')

  const vocab = new PersonalVocabulary()
  assert.equal(vocab.add({ spoken: 'sharma', canonical: 'Dr. Sharma', category: 'contact', locale: 'en-IN' }).ok, true)
  assert.equal(vocab.add({ spoken: 'sharma', canonical: 'EE-301', category: 'course', locale: 'en-IN' }).ok, false)
  vocab.forgetAll()
  assert.equal(vocab.list().length, 0)

  const mgr = new LanguagePackManager([
    { id: 'te-asr', locale: 'te-IN', role: 'asr', provider: 'IndicConformer', version: '1.0', license: 'MIT', sizeMb: 1200, expectedSha256: 'abc123', memoryBudgetMb: 2048 },
  ])
  assert.equal(mgr.install('te-asr', { consented: false, freeDiskMb: 9000, memoryFreeMb: 8000, actualSha256: 'abc123' }).ok, false)
  assert.equal(mgr.install('te-asr', { consented: true, freeDiskMb: 1000, memoryFreeMb: 8000, actualSha256: 'abc123' }).ok, false)
  assert.equal(mgr.install('te-asr', { consented: true, freeDiskMb: 9000, memoryFreeMb: 8000, actualSha256: 'badsha' }).state, 'corrupted')
  assert.equal(mgr.install('te-asr', { consented: true, freeDiskMb: 9000, memoryFreeMb: 8000, actualSha256: 'abc123' }).state, 'installed')

  const dict = new MultilingualDictation()
  dict.start()
  dict.appendSpoken('prof at the rate campus dot edu')
  dict.appendSpoken('new paragraph')
  dict.appendSpoken('తెలుగు 42')
  assert.equal(dict.text(), 'prof@campus.edu\n\nతెలుగు 42')
  dict.appendSpoken('replace last phrase with தமிழ் 42')
  assert.equal(dict.text(), 'prof@campus.edu\n\nதமிழ் 42')
})
