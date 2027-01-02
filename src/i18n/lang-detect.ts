// Prompt 214 — Per-turn script & conversation language detection with lock & app-name resistance.
import type { LocaleId } from './contract.ts'

const TELUGU_RE = /[\u0C00-\u0C7F]/g
const TAMIL_RE = /[\u0B80-\u0BFF]/g
const LATIN_RE = /[A-Za-z]/g

const ROMAN_TE = /\b(?:cheyyi|cheppu|cheppandi|teruvu|mooseyi|vethuku|aapu|voddu|meluko|matladu|telugulo|kindiki|paiki|adi|idi)\b/i
const ROMAN_TA = /\b(?:pannu|sollu|sollunga|thira|moodu|thedu|niruthu|vendaam|vendam|ezhundhiru|pesu|tamil\s*la|indha|adha|keela|mela)\b/i

export interface DetectionResult {
  locale: LocaleId
  confidence: number
  mixed: boolean
  reason: 'locked' | 'native-script' | 'romanized-cue' | 'continuity' | 'default'
  uncertain: boolean
  clarify?: string
}

export function detectTurnLanguage(
  text: string,
  options: {
    inputLocale: LocaleId | 'auto'
    lockInputLanguage: boolean
    recentLocale: LocaleId
    decoderConfidence?: number
  },
): DetectionResult {
  if (options.lockInputLanguage && options.inputLocale !== 'auto') {
    return { locale: options.inputLocale, confidence: 1, mixed: false, reason: 'locked', uncertain: false }
  }
  const teCount = (text.match(TELUGU_RE) ?? []).length
  const taCount = (text.match(TAMIL_RE) ?? []).length
  const latCount = (text.match(LATIN_RE) ?? []).length
  const total = teCount + taCount + latCount

  if (total === 0) {
    return { locale: options.recentLocale, confidence: 0.5, mixed: false, reason: 'continuity', uncertain: true, clarify: 'Could you repeat that in English, Telugu, or Tamil?' }
  }
  if (teCount > 0 && taCount > 0) {
    const dominant: LocaleId = teCount >= taCount ? 'te-IN' : 'ta-IN'
    return {
      locale: dominant,
      confidence: Math.max(teCount, taCount) / total,
      mixed: true,
      reason: 'native-script',
      uncertain: Math.abs(teCount - taCount) <= 2,
      clarify: Math.abs(teCount - taCount) <= 2 ? 'Did you want Telugu or Tamil for this reply?' : undefined,
    }
  }
  if (teCount > 0) {
    return { locale: 'te-IN', confidence: Math.min(0.99, 0.72 + (teCount / total) * 0.27), mixed: latCount > 0, reason: 'native-script', uncertain: false }
  }
  if (taCount > 0) {
    return { locale: 'ta-IN', confidence: Math.min(0.99, 0.72 + (taCount / total) * 0.27), mixed: latCount > 0, reason: 'native-script', uncertain: false }
  }
  if (ROMAN_TE.test(text)) {
    return { locale: 'te-IN', confidence: 0.86, mixed: true, reason: 'romanized-cue', uncertain: false }
  }
  if (ROMAN_TA.test(text)) {
    return { locale: 'ta-IN', confidence: 0.86, mixed: true, reason: 'romanized-cue', uncertain: false }
  }
  // Short confirmation or lone English app name keeps recent conversation language.
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length
  if (wordCount <= 2 && options.recentLocale !== 'en-IN') {
    if (/^(?:yes|ok|okay|no|stop|youtube|gmail|whatsapp|chrome|edge|calculator|notepad)$/i.test(text.trim())) {
      return { locale: options.recentLocale, confidence: 0.78, mixed: true, reason: 'continuity', uncertain: false }
    }
  }
  if (options.inputLocale !== 'auto' && options.decoderConfidence !== undefined && options.decoderConfidence < 0.45) {
    return { locale: options.inputLocale, confidence: options.decoderConfidence, mixed: false, reason: 'default', uncertain: true, clarify: 'I am not sure which language you used. Please repeat.' }
  }
  return { locale: 'en-IN', confidence: 0.9, mixed: false, reason: 'default', uncertain: false }
}
