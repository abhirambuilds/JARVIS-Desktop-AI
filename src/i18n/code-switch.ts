// Prompt 224 & 226 — Code-switched speech segmentation & protected span map for translation.
import type { LocaleId } from './contract.ts'

export interface SpeechSpan {
  text: string
  locale: LocaleId
  protected: boolean
}

const PROTECTED_RE = /(https?:\/\/\S+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\b(?:YouTube|Gmail|WhatsApp|Calculator|Notepad|VS Code|Chrome|JARVIS|FRIDAY|VLSI|Python|TypeScript|C\+\+|Ctrl\+Shift\+[A-Z])\b|\d+(?:\.\d+)?\s*(?:[×x*]\s*10[⁻+-]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+|[pnuμµmkKMG]?(?:Ω|F|A|V|Hz|W|J|Pa|mA|uF|kΩ|ms)))/g

export function protectSpans(input: string): { masked: string; spans: Array<{ token: string; value: string }> } {
  const spans: Array<{ token: string; value: string }> = []
  let idx = 0
  const masked = input.replace(PROTECTED_RE, match => {
    const token = `__SPAN_${idx++}__`
    spans.push({ token, value: match })
    return token
  })
  return { masked, spans }
}

export function restoreSpans(masked: string, spans: Array<{ token: string; value: string }>): string {
  let out = masked
  for (const s of spans) out = out.replace(s.token, () => s.value)
  return out
}

/** Splits mixed-script text cleanly by language while preserving protected product names/formulas verbatim. */
export function segmentCodeSwitched(input: string): SpeechSpan[] {
  const out: SpeechSpan[] = []
  const chunks = input.split(PROTECTED_RE)
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]
    if (!chunk) continue
    if (i % 2 === 1) {
      out.push({ text: chunk, locale: 'en-IN', protected: true })
      continue
    }
    const te = (chunk.match(/[\u0C00-\u0C7F]/g) ?? []).length
    const ta = (chunk.match(/[\u0B80-\u0BFF]/g) ?? []).length
    const locale: LocaleId = te > ta && te > 0 ? 'te-IN' : ta > 0 ? 'ta-IN' : 'en-IN'
    out.push({ text: chunk, locale, protected: false })
  }
  return out
}
