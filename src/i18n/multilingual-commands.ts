// Prompt 211/215/216/217 — Unicode-preserving normalization, trilingual wake/stop & mixed-language grammar.
import type { LocaleId } from './contract.ts'
import type { Speaker } from '../voice-gate.ts'

/** Preserves English, Telugu (\u0C00-\u0C7F), Tamil (\u0B80-\u0BFF), digits & math symbols. */
export function normalizeUnicodeSpeech(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s+\-*/=^μµΩ°.,']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const TE_JARVIS = ['జార్విస్', 'జార్విసు', 'జర్విస్']
const TE_FRIDAY = ['ఫ్రైడే', 'ఫ్రయిడే']
const TA_JARVIS = ['ஜார்விஸ்', 'ஜார்விசு']
const TA_FRIDAY = ['ஃபிரைடே', 'பிரைடே', 'ப்ரைடே']

const WAKE_WORDS = [
  'wake up', 'makeup', 'make up', 'మేలుకో', 'లేచిరా', 'எழுந்திரு', 'உணர்', 'விழித்தெழு',
]

export function detectMultilingualAddress(text: string): { speaker: Speaker; command: string; locale: LocaleId } | null {
  const norm = text.normalize('NFC').trim()
  const low = norm.toLowerCase()
  const candidates: Array<{ token: string; speaker: Speaker; locale: LocaleId }> = [
    ...TE_JARVIS.map(token => ({ token, speaker: 'jarvis' as Speaker, locale: 'te-IN' as LocaleId })),
    ...TE_FRIDAY.map(token => ({ token, speaker: 'friday' as Speaker, locale: 'te-IN' as LocaleId })),
    ...TA_JARVIS.map(token => ({ token, speaker: 'jarvis' as Speaker, locale: 'ta-IN' as LocaleId })),
    ...TA_FRIDAY.map(token => ({ token, speaker: 'friday' as Speaker, locale: 'ta-IN' as LocaleId })),
  ]
  for (const c of candidates) {
    const idx = norm.indexOf(c.token)
    if (idx === -1) continue
    // Ensure not embedded inside an unrelated word when preceded by letter.
    const before = norm.slice(0, idx).trim().replace(/[,.:;!?]+$/g, '')
    const after = norm.slice(idx + c.token.length).replace(/^[\s,.:;!?\-]+/g, '').trim()
    const isWakeOnly = WAKE_WORDS.some(w => after.toLowerCase() === w || before.toLowerCase().endsWith(w))
    const cleanedAfter = WAKE_WORDS.reduce((s, w) => s.replace(new RegExp(`^${w}[\\s,.:;!?-]*`, 'i'), ''), after).trim()
    if (!before || isWakeOnly || WAKE_WORDS.some(w => before.toLowerCase().endsWith(w))) {
      return { speaker: c.speaker, command: cleanedAfter, locale: c.locale }
    }
  }
  // Check English names followed by Telugu/Tamil wake words.
  const enMatch = /^\s*(?:wake up\s+|మేలుకో\s+|எழுந்திரு\s+)?(jarvis|friday)\b[\s,.:;!?-]*(.*)$/i.exec(low)
  if (enMatch) {
    const speaker = enMatch[1].toLowerCase() as Speaker
    const tail = enMatch[2].trim()
    if (/^(?:మేలుకో|எழுந்திரு)$/.test(tail)) return { speaker, command: '', locale: tail === 'మేలుకో' ? 'te-IN' : 'ta-IN' }
    if (/\b(?:open cheyyi|teruvu|explain pannu|thira|moodu|niruthu|aapu|cheppu|sollu)\b/i.test(tail) || /[\u0C00-\u0C7F\u0B80-\u0BFF]/.test(tail)) {
      const loc: LocaleId = /[\u0C00-\u0C7F]|\b(?:cheyyi|cheppu|aapu|teruvu)\b/i.test(tail) ? 'te-IN' : 'ta-IN'
      return { speaker, command: tail, locale: loc }
    }
  }
  return null
}

/** Prompt 216 — Universal stop across EN / TE / TA without swallowing "stopwatch" or refusal sentences. */
export function isMultilingualStop(text: string): { isStop: boolean; isRefusal: boolean } {
  const norm = text.normalize('NFC').toLowerCase().replace(/[.!?,;:]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!norm) return { isStop: false, isRefusal: false }
  if (/\bstopwatch\b/.test(norm)) return { isStop: false, isRefusal: false }
  // Strip optional leading wake names.
  const body = norm
    .replace(/^(?:(?:hey|ok|okay)\s+)?(?:jarvis|friday|జార్విస్|ఫ్రైడే|ஜார்விஸ்|ஃபிரைடே|பிரைடே)\s+/, '')
    .replace(/\s+(?:jarvis|friday|జార్విస్|ఫ్రైడే|ஜார்விஸ்|ஃபிரைடே|பிரைடே)$/, '')
    .trim()
  // Refusals ("వద్దు, పంపొద్దు", "வேண்டாம், அனுப்பாதே") must NOT be collapsed into generic stop-speech if action-bound.
  if (/(?:వద్దు|పంపొద్దు|చేయొద్దు|வேண்டாம்|வேண்டாமே|அனுப்பாதே|செய்யாதே|\bdon'?t send\b|\bno don'?t\b)/.test(body)) {
    return { isStop: false, isRefusal: true }
  }
  const stopHit = /^(?:stop|stop speaking|be quiet|ఆపు|ఆపెయ్యి|చాలు|நிறுத்து|நிறுத்துங்கள்|போதும்|aapu|niruthu)(?:\s+(?:speaking|talking|please|రా|அம்மா|now))?$/.test(body)
  return { isStop: stopHit, isRefusal: false }
}

export type MultilingualIntent =
  | { kind: 'open'; app: string; locale: LocaleId }
  | { kind: 'close_ref'; locale: LocaleId }
  | { kind: 'scroll'; direction: 'down' | 'up'; locale: LocaleId }
  | { kind: 'search'; provider: 'Google' | 'YouTube'; query: string; reusePrevious: boolean; locale: LocaleId }
  | { kind: 'screen_describe'; locale: LocaleId }
  | { kind: 'explain_ref'; simpler: boolean; locale: LocaleId }
  | { kind: 'guide_click'; locale: LocaleId }
  | { kind: 'stop_sharing'; locale: LocaleId }
  | { kind: 'show_commands'; locale: LocaleId }

const APP_MAP: Array<[RegExp, string]> = [
  [/calculator|కాలిక్యులేటర్|கால்குலேட்ட(?:ர்|ரைத்?)/, 'Calculator'],
  [/notepad|నోట్[‌ ]?ప్యాడ్|நோட்பேட்/, 'Notepad'],
  [/whatsapp|వాట్సాప్|வாட்ஸ்அப்/, 'WhatsApp'],
  [/chrome|క్రోమ్|குரோம்/, 'Google Chrome'],
  [/youtube|యూట్యూబ్|யூடியூப்/, 'YouTube'],
  [/gmail|జీమెయిల్|ஜிமெயில்/, 'Gmail'],
]

function detectLocale(text: string): LocaleId {
  if (/[\u0C00-\u0C7F]|\b(?:cheyyi|cheppu|teruvu|mooseyi|vethuku|aapu)\b/i.test(text)) return 'te-IN'
  if (/[\u0B80-\u0BFF]|\b(?:pannu|sollu|thira|moodu|thedu|niruthu|indha)\b/i.test(text)) return 'ta-IN'
  return 'en-IN'
}

/** Prompt 217 — Mixed-language typed intent grammar across English, తెలుగు, தமிழ் & Romanized forms. */
export function parseMultilingualIntent(rawText: string): MultilingualIntent | null {
  const raw = rawText.normalize('NFC').trim()
  // Reject explicit negations before checking action verbs!
  if (/(?:వద్దు|తెరవొద్దు|మూయొద్దు|పంపొద్దు|வேண்டாம்|திறக்காதே|மூடாதே|அனுப்பாதே|\bdon'?t\b|\bdo not\b|\bnever\b)/i.test(raw)) {
    return null
  }
  const stripped = (detectMultilingualAddress(raw)?.command ?? raw)
    .replace(/^(?:(?:hey|hi|ok|okay)\s+)?(?:jarvis|friday)\s*[,.:;-]?\s*/i, '')
    .replace(/[.!?]+$/g, '')
    .trim()
  const low = stripped.toLowerCase()
  const locale = detectLocale(stripped)

  if (/(?:కమాండ్లు చూపించు|கட்டளைகளைக் காட்டு|கட்டளைகளை காட்டு|^show commands$)/.test(low)) return { kind: 'show_commands', locale }
  if (/(?:నా స్క్రీన్ చూడటం ఆపు|என் திரையைப் பார்ப்பதை நிறுத்து|stop looking at my screen)/.test(low)) return { kind: 'stop_sharing', locale }
  if (/(?:ఎక్కడ క్లిక్ చేయాలో చూపించు|எங்கே கிளிக் செய்ய வேண்டும் என்று காட்டு|show me where to click)/.test(low)) return { kind: 'guide_click', locale }
  if (/(?:నా స్క్రీన్ మీద ఏముంది|என் திரையில் என்ன இருக்கிறது|what'?s on my screen|what is on my screen)/.test(low)) return { kind: 'screen_describe', locale }
  if (/(?:ఇంకా సులభంగా చెప్పు|இன்னும் எளிதாகச் சொல்|இன்னும் எளிதாக சொல்|explain it more simply|simpler)/.test(low)) return { kind: 'explain_ref', simpler: true, locale }
  if (/(?:ఈ లైన్ అర్థం చెప్పు|இந்த வரியை விளக்கு|indha line[- ]?a explain pannu|ee line explain cheyyi|explain this line)/.test(low)) return { kind: 'explain_ref', simpler: false, locale }
  if (/(?:దాన్ని మూసేయి|அதை மூடு|^close it$|daanni mooseyi|adha moodu)/.test(low)) return { kind: 'close_ref', locale }
  if (/(?:కిందికి స్క్రోల్|கீழே ஸ்க்ரோல்|scroll down|kindiki scroll|keela scroll)/.test(low)) return { kind: 'scroll', direction: 'down', locale }
  if (/(?:పైకి స్క్రోల్|மேலே ஸ்க்ரோல்|scroll up|paiki scroll|mela scroll)/.test(low)) return { kind: 'scroll', direction: 'up', locale }

  // Follow-up search reusing prior query ("అదే విషయం యూట్యూబ్‌లో వెతుకు" / "அதையே யூடியூபில் தேடு").
  if (/(?:అదే విషయం|அதையே|same thing)/.test(low) && /(?:యూట్యూబ్|யூடியூ(?:ப்|பி)|youtube)/i.test(low)) {
    return { kind: 'search', provider: 'YouTube', query: '', reusePrevious: true, locale }
  }
  if (/(?:అదే విషయం|அதையே|same thing)/.test(low) && /(?:గూగుల్|கூகு(?:ள்|ளி)|google)/i.test(low)) {
    return { kind: 'search', provider: 'Google', query: '', reusePrevious: true, locale }
  }

  // Telugu search: గూగుల్‌లో X గురించి వెతుకు
  const teSearch = /(గూగుల్‌?లో|యూట్యూబ్‌?లో)\s+(.+?)(?:\s+గురించి)?\s+(?:వెతుకు|సెర్చ్\s*చేయి)/i.exec(stripped)
  if (teSearch) {
    return {
      kind: 'search',
      provider: /యూట్యూబ్/.test(teSearch[1]) ? 'YouTube' : 'Google',
      query: teSearch[2].trim(),
      reusePrevious: false,
      locale: 'te-IN',
    }
  }
  // Tamil search: கூகுளில் X பற்றித் தேடு
  const taSearch = /(கூகுளில்|யூடியூபில்)\s+(.+?)(?:\s+(?:பற்றித்?|பற்றி))?\s+தேடு/i.exec(stripped)
  if (taSearch) {
    return {
      kind: 'search',
      provider: /யூடியூபில்/.test(taSearch[1]) ? 'YouTube' : 'Google',
      query: taSearch[2].trim(),
      reusePrevious: false,
      locale: 'ta-IN',
    }
  }
  // English search
  const enSearch = /^search (google|youtube) for (.+)$/i.exec(stripped)
  if (enSearch) {
    return {
      kind: 'search',
      provider: enSearch[1].toLowerCase() === 'youtube' ? 'YouTube' : 'Google',
      query: enSearch[2].trim(),
      reusePrevious: false,
      locale: 'en-IN',
    }
  }

  // Mixed/native open commands ("Jarvis, calculator open cheyyi", "కాలిక్యులేటర్ తెరువు", "கால்குலேட்டரைத் திற")
  if (/(?:తెరువు|ఓపెన్ చేయి|open cheyyi|திற|open panna|\bopen\b)/i.test(low)) {
    for (const [re, app] of APP_MAP) {
      if (re.test(low)) return { kind: 'open', app, locale }
    }
  }
  return null
}

// The exploratory intent classifier also matches phrases inside sentences.
// Only whole, unambiguous commands may enter the existing desktop dispatcher.
export function localizedDesktopCommand(input:string):string|null {
  const request=input.normalize('NFC').trim().replace(/[.!?]+$/,'').trim()
  const body=request.replace(/^(?:జార్విస్|ఫ్రైడే|ஜார்விஸ்|ஃபிரைடே|பிரைடே|jarvis|friday)[\s,]+/i,'')
  if(/^(?:కమాండ్లు చూపించు|கட்டளைகளைக் காட்டு|கட்டளைகளை காட்டு)$/u.test(body))return 'show commands'
  if(/^(?:దాన్ని మూసేయి|அதை மூடு|daanni mooseyi|adha moodu)$/i.test(body))return 'close it'
  if(/^(?:కిందికి స్క్రోల్(?: చేయి)?|கீழே ஸ்க்ரோல்(?: செய்)?|kindiki scroll|keela scroll)$/i.test(body))return 'scroll down'
  if(/^(?:పైకి స్క్రోల్(?: చేయి)?|மேலே ஸ்க்ரோல்(?: செய்)?|paiki scroll|mela scroll)$/i.test(body))return 'scroll up'
  if(/^(?:ఇంకా సులభంగా చెప్పు|இன்னும் எளிதாகச்? சொல்)$/u.test(body))return 'explain more simply'
  const open=/^(.+?)\s+(?:తెరువు|ఓపెన్ చేయి|open cheyyi|திற|திறக்கவும்|open pannu|open panna|teruvu|thira)$/i.exec(body)
  if(open){
    for(const [pattern,name] of APP_MAP){
      const match=pattern.exec(open[1].toLowerCase())
      if(match && match[0]===open[1].toLowerCase())return 'open '+name
    }
  }
  return null
}

export function mixedRefusal(input:string):boolean {
  return /(?:వద్దు|తెరవొద్దు|మూయొద్దు|చేయొద్దు|పంపొద్దు|చేయకు|వద్దని|வேண்டாம்|வேணாம்|திறக்காதே|மூடாதே|அனுப்பாதே|செய்யாதே|\b(?:vaddu|vendam|vendaam)\b)/iu.test(input.normalize('NFC'))
}
