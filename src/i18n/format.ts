// Prompt 206 — Indian digit grouping, lakh/crore, dates, times, fractions & SI engineering units.
// Keeps raw numeric values strictly separate from localized display/spoken rendering.
import type { LocaleId } from './contract.ts'

export function formatIndianNumber(value: number, maxDecimals = 4): string {
  if (!Number.isFinite(value)) return String(value)
  const neg = value < 0
  const abs = Math.abs(value)
  const [intPart, decPart] = abs.toFixed(maxDecimals).replace(/\.?0+$/, '').split('.')
  let grouped = intPart
  if (intPart.length > 3) {
    const last3 = intPart.slice(-3)
    const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')
    grouped = `${rest},${last3}`
  }
  return `${neg ? '−' : ''}${grouped}${decPart ? '.' + decPart : ''}`
}

export function parseIndianNumber(text: string): number | null {
  const cleaned = text.trim().replace(/[−–]/g, '-').replace(/,/g, '')
  const lakhMatch = /^(-?\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs|లక్ష|లక్షలు|இலட்சம்|லட்சம்)$/i.exec(cleaned)
  if (lakhMatch) return Number(lakhMatch[1]) * 100000
  const croreMatch = /^(-?\d+(?:\.\d+)?)\s*(?:crore|crores|కోటి|కోట్లు|கோடி)$/i.exec(cleaned)
  if (croreMatch) return Number(croreMatch[1]) * 10000000
  const sciMatch = /^(-?\d+(?:\.\d+)?)\s*(?:[x×*]\s*10\^?([−+-]?\d+))$/i.exec(cleaned)
  if (sciMatch) return Number(sciMatch[1]) * Math.pow(10, Number(sciMatch[2].replace('−', '-')))
  const supMap: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' }
  const unicodeSci = /^10([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)$/.exec(cleaned)
  if (unicodeSci) {
    const exp = [...unicodeSci[1]].map(ch => supMap[ch] ?? ch).join('')
    return Math.pow(10, Number(exp))
  }
  if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned)
    return Number.isFinite(n) ? n : null
  }
  return null
}

const SI_SCALE: Record<string, number> = {
  p: 1e-12, n: 1e-9, u: 1e-6, 'μ': 1e-6, 'µ': 1e-6, m: 1e-3,
  '': 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9,
}

export interface ParsedMeasurement {
  raw: string
  value: number
  prefix: string
  unit: string
  baseValue: number
}

export function parseMeasurement(text: string): ParsedMeasurement | null {
  const m = /^\s*([−+-]?\d+(?:,\d+)*(?:\.\d+)?)\s*([pnuμµmkKMG]?)(A|V|Ω|Ohm|F|Hz|W|J|Pa|N|m|s|°C|C)\s*$/.exec(text)
  if (!m) return null
  const value = Number(m[1].replace(/[−–]/g, '-').replace(/,/g, ''))
  if (!Number.isFinite(value)) return null
  const prefix = m[2]
  const scale = SI_SCALE[prefix] ?? 1
  return { raw: text.trim(), value, prefix, unit: m[3], baseValue: value * scale }
}

export function formatRelativeDate(refDate: Date, offsetDays: number, locale: LocaleId, midnight = false): {
  iso: string
  label: string
} {
  const target = new Date(refDate.getTime())
  target.setDate(target.getDate() + offsetDays)
  if (midnight) target.setHours(0, 0, 0, 0)
  const iso = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}${midnight ? 'T00:00:00' : ''}`
  const label = new Intl.DateTimeFormat(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(target)
  return { iso, label }
}

export function formatTimeLocalized(date: Date, locale: LocaleId, hour12 = true): string {
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', hour12 }).format(date)
}

export function formatUnitSpoken(value: number, unit: string, locale: LocaleId): string {
  const numStr = formatIndianNumber(value)
  if (locale === 'te-IN') {
    const u = unit === '°C' ? 'డిగ్రీల సెల్సియస్' : unit === 'mA' ? 'మిల్లీఆంపియర్లు' : unit
    return `${numStr} ${u}`
  }
  if (locale === 'ta-IN') {
    const u = unit === '°C' ? 'டிகிரி செல்சியஸ்' : unit === 'mA' ? 'மில்லிஆம்பியர்கள்' : unit
    return `${numStr} ${u}`
  }
  const u = unit === '°C' ? 'degrees Celsius' : unit === 'mA' ? 'milliamps' : unit
  return `${numStr} ${u}`
}
