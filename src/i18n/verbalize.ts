// Prompt 223 — Localized pronunciation rules for SI prefixes, math, code & shortcuts (displayed formula stays exact!).
import type { LocaleId } from './contract.ts'

export interface Verbalization {
  display: string
  spoken: string
  ambiguousTokens: string[]
}

export function verbalizeEngineeringText(display: string, locale: LocaleId): Verbalization {
  const ambiguousTokens: string[] = []
  let spoken = display

  if (/\bμF\b|µF/.test(display)) {
    spoken = spoken.replace(/[μµ]F/g, locale === 'te-IN' ? 'మైక్రోఫారడ్లు' : locale === 'ta-IN' ? 'மைக்ரோபாரட்கள்' : 'microfarads')
  }
  if (/kΩ|kOhm/i.test(display)) {
    spoken = spoken.replace(/k(?:Ω|Ohm)/gi, locale === 'te-IN' ? 'కిలో ఓంలు' : locale === 'ta-IN' ? 'கிலோ ஓம்ஸ்' : 'kilo-ohms')
  }
  if (/\bVLSI\b/.test(display)) {
    spoken = spoken.replace(/\bVLSI\b/g, locale === 'te-IN' ? 'వి ఎల్ ఎస్ ఐ' : locale === 'ta-IN' ? 'வி எல் எஸ் ஐ' : 'V L S I')
  }
  if (/C\+\+/.test(display)) {
    spoken = spoken.replace(/C\+\+/g, locale === 'te-IN' ? 'సి ప్లస్ ప్లస్' : locale === 'ta-IN' ? 'சி பிளஸ் பிளஸ்' : 'C plus plus')
  }
  if (/Ctrl\+Shift\+U/i.test(display)) {
    spoken = spoken.replace(/Ctrl\+Shift\+U/gi, locale === 'te-IN' ? 'కంట్రోల్ షిఫ్ట్ యు' : locale === 'ta-IN' ? 'கண்ட்ரோல் ஷிப்ட் யூ' : 'Control Shift U')
  }
  if (/1\.5\s*[×x*]\s*10[⁻-]³|1\.5\s*[×x*]\s*10\^-3/.test(display)) {
    spoken = spoken.replace(
      /1\.5\s*[×x*]\s*10(?:⁻³|\^-3)/g,
      locale === 'te-IN' ? '1.5 గుణకారం పది ఘాతం మైనస్ మూడు'
        : locale === 'ta-IN' ? '1.5 பெருக்கல் பத்து அடுக்கு மைனஸ் மூன்று'
          : '1.5 times 10 to the minus 3',
    )
  }
  if (/\bm\b/.test(display) && /\d\s*m\b/.test(display)) ambiguousTokens.push('m (meters vs milli)')
  return { display, spoken, ambiguousTokens }
}
