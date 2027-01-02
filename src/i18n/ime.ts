// Prompt 204/205 — Grapheme-safe truncation, Windows IME composition guard & Romanized switches.
import type { LocaleId } from './contract.ts'

export function graphemeLength(text: string): number {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    let n = 0
    for (const _ of seg.segment(text)) n++
    return n
  }
  return Array.from(text).length
}

/** Grapheme-safe truncation so Telugu/Tamil combining vowel signs (matras) are never split. */
export function truncateGraphemes(text: string, maxClusters: number, ellipsis = '…'): string {
  if (maxClusters <= 0) return ''
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    const clusters = Array.from(seg.segment(text), s => s.segment)
    if (clusters.length <= maxClusters) return text
    return clusters.slice(0, maxClusters).join('') + ellipsis
  }
  const arr = Array.from(text)
  return arr.length <= maxClusters ? text : arr.slice(0, maxClusters).join('') + ellipsis
}

/** Blocks Enter execution while Windows IME composition (Telugu/Tamil) is unfinished. */
export function shouldExecuteOnKey(e: { key: string; isComposing?: boolean; keyCode?: number }, activeComposition: boolean): boolean {
  if (e.key !== 'Enter') return false
  if (activeComposition || e.isComposing || e.keyCode === 229) return false
  return true
}

/** Prompt 205 & 210 — Detects explicit language-switch requests across native & Romanized scripts. */
export function parseLanguageSwitchCommand(text: string): { locale: LocaleId; surface: 'ui' | 'output' | 'all' } | null {
  const raw = text.trim()
  const low = raw.toLowerCase().replace(/[.!?]+$/g, '').trim()
  if (/^(?:speak|reply|talk|answer|respond) in telugu$|^(?:telugulo|telugu lo) (?:cheppu|matladu|cheppandi|speak)|తెలుగులో (?:మాట్లాడు|చెప్పు|చెప్పండి)|^telugu(?: please)?$/.test(low) || /తెలుగులో\s*(?:మాట్లాడు|చెప్పు|చెప్పండి)/.test(raw)) {
    return { locale: 'te-IN', surface: 'output' }
  }
  if (/^(?:speak|reply|talk|answer|respond) in tamil$|^(?:tamil la|tamilla|tamilil) (?:sollu|pesu|sollunga)|தமிழில் (?:பேசு|சொல்|சொல்லுங்கள்)|^tamil(?: please)?$/.test(low) || /தமிழில்\s*(?:பேசு|சொல்|சொல்லுங்கள்)/.test(raw)) {
    return { locale: 'ta-IN', surface: 'output' }
  }
  if (/^(?:speak|reply|talk|answer|respond) in english$|ఇంగ్లీష్[‌\s]*లో (?:మాట్లాడు|చెప్పు)|ஆங்கிலத்தில் (?:பேசு|சொல்)|englishlo cheppu|english la sollu/.test(low) || /ఇంగ్లీష్[‌\s]*లో\s*(?:మాట్లాడు|చెప్పు)|ஆங்கிலத்தில்\s*(?:பேசு|சொல்)/.test(raw)) {
    return { locale: 'en-IN', surface: 'output' }
  }
  if (/switch (?:app |ui |interface )?(?:to )?telugu|తెలుగు(?:లో)? ఇంటర్‌ఫేస్/.test(low)) return { locale: 'te-IN', surface: 'ui' }
  if (/switch (?:app |ui |interface )?(?:to )?tamil|தமிழ் இடைமுகம்/.test(low)) return { locale: 'ta-IN', surface: 'ui' }
  if (/switch (?:app |ui |interface )?(?:to )?english/.test(low)) return { locale: 'en-IN', surface: 'ui' }
  return null
}

/** Suggests unambiguous alternatives for common Romanized Telugu/Tamil intent phrases. */
export function romanizedHints(input: string): Array<{ roman: string; native: string; locale: LocaleId; meaning: string }> {
  const low = input.trim().toLowerCase()
  const dict: Array<{ roman: string; native: string; locale: LocaleId; meaning: string }> = [
    { roman: 'telugulo cheppu', native: 'తెలుగులో చెప్పు', locale: 'te-IN', meaning: 'Speak in Telugu' },
    { roman: 'tamil la sollu', native: 'தமிழில் சொல்', locale: 'ta-IN', meaning: 'Speak in Tamil' },
    { roman: 'calculator open cheyyi', native: 'కాలిక్యులేటర్ తెరువు', locale: 'te-IN', meaning: 'Open Calculator' },
    { roman: 'indha line-a explain pannu', native: 'இந்த வரியை விளக்கு', locale: 'ta-IN', meaning: 'Explain this line' },
    { roman: 'aapu', native: 'ఆపు', locale: 'te-IN', meaning: 'Stop speaking' },
    { roman: 'niruthu', native: 'நிறுத்து', locale: 'ta-IN', meaning: 'Stop speaking' },
  ]
  if (!low) return []
  return dict.filter(d => d.roman.includes(low) || d.meaning.toLowerCase().includes(low) || low.includes(d.roman.split(' ')[0]))
}
