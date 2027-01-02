// Prompt 228 — Approvals that cannot be mistranslated or bypassed by positive-inside-negative phrases.
import type { LocaleId } from './contract.ts'

export type TrilingualDecision = 'confirm' | 'cancel' | 'correct' | 'ambiguous'

const NEGATIVE_OR_CORRECTION = /(?:వద్దు|పంపొద్దు|చేయొద్దు|మార్చు|కానీ|కాదు|వేరే|வேண்டாம்|அனுப்பாதே|செய்யாதே|மாற்று|ஆனால்|இல்லை|வேறு|\bdon'?t\b|\bdo not\b|\bnot\b|\bbut\b|\bchange\b|\bwait\b|\bcancel\b|\bno\b|\bnever ?mind\b|\babort\b)/i
const QUOTED_RE = /["“”'‘’].+["“”'‘’]/

const CLEAN_CONFIRM_EN = /^(?:(?:uh|um|okay|ok|well) )?(?:yes(?: (?:please(?: confirm)?|confirmed|confirm(?: it)?|go ahead|do it|proceed))?|(?:yeah|yep|sure)(?: confirm(?: it)?)?|ok(?:ay)? confirm(?: it)?|confirm(?: yes| it|ed)?|go ahead|proceed|do it|approved?)$/i
const CLEAN_CONFIRM_TE = /^(?:అవును(?:[ ,]+(?:నిర్ధారించు|నిర్ధారించండి|చేయి|సరే))?|నిర్ధారించు|నిర్ధారించండి)$/
const CLEAN_CONFIRM_TA = /^(?:ஆம்(?:[ ,]+(?:உறுதிப்படுத்து|உறுதிப்படுத்துங்கள்|செய்|சரி))?|உறுதிப்படுத்து|உறுதிப்படுத்துங்கள்)$/

const CLEAN_CANCEL = /^(?:no|cancel(?:led|ed| it)?|stop|never ?mind|వద్దు|రద్దు(?: చేయి)?|పంపొద్దు|ఆపు|வேண்டாம்|ரத்து(?: செய்)?|அனுப்பாதே|நிறுத்து)$/i

export function classifyTrilingualApproval(
  utterance: string,
  options: { hasPending: boolean; expired?: boolean; quoted?: boolean } = { hasPending: true },
): TrilingualDecision {
  if (!options.hasPending || options.expired) return 'ambiguous'
  const raw = utterance.normalize('NFC').replace(/[.!?]+$/g, '').trim()
  if (!raw) return 'ambiguous'
  // Quoted speech or transcripts must NEVER authorize an action!
  if (options.quoted || QUOTED_RE.test(raw)) return 'ambiguous'
  // Any correction marker ("yes, but change the recipient", "అవును, కానీ పంపొద్దు", "சரி, ஆனால் அனுப்பாதே") blocks confirm!
  if (/(?:మార్చు|மாற்று|\bchange\b|\breplace\b|\binstead\b)/i.test(raw)) return 'correct'
  if (CLEAN_CANCEL.test(raw)) return 'cancel'
  if (NEGATIVE_OR_CORRECTION.test(raw)) return 'cancel'
  if (CLEAN_CONFIRM_EN.test(raw.replace(/[,\s]+/g,' ')) || CLEAN_CONFIRM_TE.test(raw) || CLEAN_CONFIRM_TA.test(raw)) return 'confirm'
  return 'ambiguous'
}

export function localizedApprovalReadback(
  agent: 'JARVIS' | 'FRIDAY',
  target: string,
  action: string,
  payload: string,
  locale: LocaleId,
): string {
  if (locale === 'te-IN') return `${agent}: ${target} పై ${action} చేయాలా? వివరాలు: ${payload}. అవును, నిర్ధారించు లేదా వద్దు అని చెప్పండి.`
  if (locale === 'ta-IN') return `${agent}: ${target}-இல் ${action} செய்யவா? விவரம்: ${payload}. ஆம், உறுதிப்படுத்து அல்லது வேண்டாம் என்று கூறுங்கள்.`
  return `${agent}: ${action} on ${target}? Payload: ${payload}. Say Yes, confirm or Cancel.`
}
