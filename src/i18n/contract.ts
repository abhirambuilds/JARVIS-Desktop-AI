// Prompt 201 — One stable trilingual language contract & honest capability matrix.
export type LocaleId = 'en-IN' | 'te-IN' | 'ta-IN'
export type ProviderStatus = 'ready' | 'missing-pack' | 'partial' | 'unavailable'

export interface LanguagePreferences {
  uiLocale: LocaleId
  inputLocale: LocaleId | 'auto'
  outputLocale: LocaleId
  dictationLocale: LocaleId | 'auto'
  lockInputLanguage: boolean
}

export const DEFAULT_LANG_PREFS: LanguagePreferences = {
  uiLocale: 'en-IN',
  inputLocale: 'en-IN',
  outputLocale: 'en-IN',
  dictationLocale: 'en-IN',
  lockInputLanguage: false,
}

export const LOCALE_META: Record<LocaleId, {
  nativeName: string
  englishName: string
  sampleLine: string
  script: 'Latin' | 'Telugu' | 'Tamil'
}> = {
  'en-IN': {
    nativeName: 'English (India)',
    englishName: 'English',
    sampleLine: 'Standing by for your command.',
    script: 'Latin',
  },
  'te-IN': {
    nativeName: 'తెలుగు',
    englishName: 'Telugu',
    sampleLine: 'మీ ఆదేశం కోసం సిద్ధంగా ఉన్నాను.',
    script: 'Telugu',
  },
  'ta-IN': {
    nativeName: 'தமிழ்',
    englishName: 'Tamil',
    sampleLine: 'உங்கள் கட்டளைக்குத் தயாராக இருக்கிறேன்.',
    script: 'Tamil',
  },
}

export interface CapabilityEntry {
  locale: LocaleId
  ui: ProviderStatus
  fonts: ProviderStatus
  commandGrammar: ProviderStatus
  asr: { status: ProviderStatus; provider: string; sizeHint: string; license: string; note: string }
  tts: { status: ProviderStatus; provider: string; sizeHint: string; license: string; note: string }
  ocr: { status: ProviderStatus; provider: string; sizeHint: string; license: string; note: string }
  llm: { status: ProviderStatus; provider: string; note: string }
}

// Honest baseline reflecting the verified laptop state on 2027-01-02 (updated dynamically by /voice/languages).
export const DEFAULT_CAPABILITY_MATRIX: Record<LocaleId, CapabilityEntry> = {
  'en-IN': {
    locale: 'en-IN',
    ui: 'ready',
    fonts: 'ready',
    commandGrammar: 'ready',
    asr: { status: 'ready', provider: 'Parakeet CTC + Faster-Whisper (tiny.en / small.en)', sizeHint: 'Installed', license: 'Apache-2.0 / MIT', note: 'Primary fast local English path.' },
    tts: { status: 'ready', provider: 'Kokoro v1.0 ONNX (int8)', sizeHint: 'Installed', license: 'Apache-2.0 (espeak-ng GPL-3.0 dep)', note: 'Distinct original JARVIS & FRIDAY voices.' },
    ocr: { status: 'ready', provider: 'Windows OCR (en-US / en-GB)', sizeHint: 'Installed', license: 'Windows OS', note: '20/20 exact fixture check.' },
    llm: { status: 'ready', provider: 'Ollama qwen3:4b / qwen3-vl:2b', note: 'Local offline inference.' },
  },
  'te-IN': {
    locale: 'te-IN',
    ui: 'ready',
    fonts: 'ready',
    commandGrammar: 'ready',
    asr: { status: 'missing-pack', provider: 'IndicConformerASR 600M or Whisper multilingual', sizeHint: '~1.2–2.4 GB', license: 'MIT', note: 'English-only tiny.en/small.en cannot recognize Telugu speech. Explicit pack install required.' },
    tts: { status: 'missing-pack', provider: 'Indic Parler-TTS (880M) or Windows te-IN voice', sizeHint: '~1.8–3.5 GB', license: 'Apache-2.0', note: 'No local Telugu TTS voice installed. Will never fake English voice reading Telugu script.' },
    ocr: { status: 'missing-pack', provider: 'Windows Telugu OCR or Tesseract tel.traineddata', sizeHint: '~15–45 MB', license: 'Windows OS / Apache-2.0', note: 'Windows OCR lists en-US/en-GB only on this device.' },
    llm: { status: 'partial', provider: 'Ollama qwen3:4b', note: 'Supports basic Telugu text; native quality needs owner review.' },
  },
  'ta-IN': {
    locale: 'ta-IN',
    ui: 'ready',
    fonts: 'ready',
    commandGrammar: 'ready',
    asr: { status: 'missing-pack', provider: 'IndicConformerASR 600M or Whisper multilingual', sizeHint: '~1.2–2.4 GB', license: 'MIT', note: 'English-only tiny.en/small.en cannot recognize Tamil speech. Explicit pack install required.' },
    tts: { status: 'missing-pack', provider: 'Indic Parler-TTS (880M) or Windows ta-IN voice', sizeHint: '~1.8–3.5 GB', license: 'Apache-2.0', note: 'No local Tamil TTS voice installed. Will never fake English voice reading Tamil script.' },
    ocr: { status: 'missing-pack', provider: 'Windows Tamil OCR or Tesseract tam.traineddata', sizeHint: '~15–45 MB', license: 'Windows OS / Apache-2.0', note: 'Windows OCR lists en-US/en-GB only on this device.' },
    llm: { status: 'partial', provider: 'Ollama qwen3:4b', note: 'Supports basic Tamil text; native quality needs owner review.' },
  },
}

const STORAGE_KEY = 'jarvis-lang-prefs-v1'

export function isLocaleId(v: unknown): v is LocaleId {
  return v === 'en-IN' || v === 'te-IN' || v === 'ta-IN'
}

export function loadLanguagePrefs(storage?: Pick<Storage, 'getItem'>): LanguagePreferences {
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_LANG_PREFS }
    const p = JSON.parse(raw) as Partial<LanguagePreferences>
    return {
      uiLocale: isLocaleId(p.uiLocale) ? p.uiLocale : 'en-IN',
      inputLocale: p.inputLocale === 'auto' || isLocaleId(p.inputLocale) ? p.inputLocale : 'en-IN',
      outputLocale: isLocaleId(p.outputLocale) ? p.outputLocale : 'en-IN',
      dictationLocale: p.dictationLocale === 'auto' || isLocaleId(p.dictationLocale) ? p.dictationLocale : 'en-IN',
      lockInputLanguage: p.lockInputLanguage === true,
    }
  } catch {
    return { ...DEFAULT_LANG_PREFS }
  }
}

export function saveLanguagePrefs(prefs: LanguagePreferences, storage?: Pick<Storage, 'setItem'>): boolean {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(prefs))
    return true
  } catch {
    return false
  }
}

export function resetLanguagePrefs(storage?: Pick<Storage, 'removeItem'>): LanguagePreferences {
  try { storage?.removeItem(STORAGE_KEY) } catch {}
  return { ...DEFAULT_LANG_PREFS }
}

export function setSurfaceLocale(
  prefs: LanguagePreferences,
  surface: 'ui' | 'input' | 'output' | 'dictation' | 'all',
  locale: LocaleId,
): LanguagePreferences {
  if (surface === 'all') return { ...prefs, uiLocale: locale, inputLocale: locale, outputLocale: locale, dictationLocale: locale }
  if (surface === 'ui') return { ...prefs, uiLocale: locale }
  if (surface === 'input') return { ...prefs, inputLocale: locale }
  if (surface === 'output') return { ...prefs, outputLocale: locale }
  return { ...prefs, dictationLocale: locale }
}
