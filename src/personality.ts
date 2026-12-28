// Phase 06 original assistant personality configurations, speech formatting,
// conversational preferences, and varied non-repeating acknowledgements.

import type { Speaker } from './voice-gate'

export type Verbosity = 'short' | 'normal' | 'detailed'

export interface SpeechPreferences {
  speedScale: number
  verbosity: Verbosity
  formalAddress: boolean
}

export const defaultPreferences: SpeechPreferences = {
  speedScale: 1.0,
  verbosity: 'normal',
  formalAddress: false,
}

export interface AgentPersonality {
  readonly id: Speaker
  readonly name: string
  readonly gender: 'male' | 'female'
  readonly tone: string
  readonly baseSpeed: number
  readonly stylePrompt: string
}

export const PERSONALITIES: Readonly<Record<Speaker, AgentPersonality>> = Object.freeze({
  jarvis: Object.freeze({
    id: 'jarvis',
    name: 'Jarvis',
    gender: 'male',
    tone: 'calm, confident, authoritative, concise, technically sharp',
    baseSpeed: 0.95,
    stylePrompt:
      'Speak in short, precise sentences with calm, understated confidence. Be technically accurate with occasional dry professional wit when appropriate. Avoid repeating formal honorifics.',
  }),
  friday: Object.freeze({
    id: 'friday',
    name: 'Friday',
    gender: 'female',
    tone: 'clear, intelligent, friendly, efficient, conversational',
    baseSpeed: 1.0,
    stylePrompt:
      'Speak clearly in warm, efficient, slightly conversational sentences. Lead with the practical answer first.',
  }),
})

export function timeGreeting(speaker: Speaker, now = new Date(), formalAddress = false): string {
  const hour = now.getHours()
  const salutation =
    hour >= 5 && hour < 12
      ? 'Good morning'
      : hour >= 12 && hour < 17
        ? 'Good afternoon'
        : hour >= 17 && hour < 22
          ? 'Good evening'
          : 'Working late'
  const honorific = formalAddress ? (speaker === 'jarvis' ? ', sir' : '') : ''
  if (speaker === 'jarvis') {
    return `${salutation}${honorific}. Jarvis online and standing by.`
  }
  return `${salutation}. Friday here—how can I help?`
}

const ACK_TEMPLATES: Record<Speaker, Record<string, readonly string[]>> = {
  jarvis: {
    open: ['Opening {target}.', 'Bringing up {target}.', '{target} is ready.'],
    close: ['Closing {target}.', 'Done.', 'Closing that window.'],
    focus: ['{target} is in front.', 'Switching to {target}.'],
    minimize: ['Minimizing {target}.', 'Done.'],
    maximize: ['Maximizing {target}.', 'Done.'],
    restore: ['Restoring {target}.', '{target} is back in front.'],
    search: ['Searching {target}.', 'On it.'],
    media: ['Done.', 'Adjusted.'],
    cancel: ['Cancelled.', 'Very well.'],
    sleep: ['Standing by.', 'Back in standby.'],
  },
  friday: {
    open: ['Opening {target}.', 'Pulling up {target}.', 'Got {target} ready.'],
    close: ['Closing {target}.', 'Done.', 'Closing it now.'],
    focus: ['Bringing {target} up.', '{target} is in front.'],
    minimize: ['Minimizing {target}.', 'All set.'],
    maximize: ['Maximizing {target}.', 'Done.'],
    restore: ['Restoring {target}.', 'Got {target} back up.'],
    search: ['Searching {target}.', 'On it.'],
    media: ['Done.', 'All set.'],
    cancel: ['Cancelled.', 'Got it, dropped.'],
    sleep: ['Back in standby.', 'Standing by.'],
  },
}

export class AcknowledgementPicker {
  private lastIndex = new Map<string, number>()

  pick(speaker: Speaker, category: string, target = ''): string {
    const bank = ACK_TEMPLATES[speaker][category] ?? ['Done.']
    const key = `${speaker}:${category}`
    const prev = this.lastIndex.get(key) ?? -1
    const next = bank.length > 1 ? (prev + 1) % bank.length : 0
    this.lastIndex.set(key, next)
    return bank[next].replace('{target}', target).trim()
  }

  reset() {
    this.lastIndex.clear()
  }
}

export function clampSpeed(value: number): number {
  if (!Number.isFinite(value)) return 1.0
  return Math.min(1.35, Math.max(0.75, Math.round(value * 100) / 100))
}

export type ConversationPreferenceCommand =
  | { kind: 'speed'; delta: 'slower' | 'faster' | 'normal' }
  | { kind: 'verbosity'; value: Verbosity }
  | { kind: 'switch'; speaker: Speaker }
  | { kind: 'repeat' }
  | { kind: 'formal'; enabled: boolean }

export function conversationCommand(words: string): ConversationPreferenceCommand | null {
  if (/^(?:speak |talk )?(?:slower|more slowly)|slow down$/.test(words)) {
    return { kind: 'speed', delta: 'slower' }
  }
  if (/^(?:speak |talk )?(?:faster|more quickly)|speed up$/.test(words)) {
    return { kind: 'speed', delta: 'faster' }
  }
  if (/^(?:back to )?normal speed|reset (?:voice |speaking )?speed$/.test(words)) {
    return { kind: 'speed', delta: 'normal' }
  }
  if (/^(?:keep it short|make it shorter|shorter|be brief|shorter answers?|short answers?|concise mode)$/.test(words)) {
    return { kind: 'verbosity', value: 'short' }
  }
  if (/^(?:explain in detail|more detail|detailed answers?|longer answers?|full detail)$/.test(words)) {
    return { kind: 'verbosity', value: 'detailed' }
  }
  if (/^(?:explain (?:it |that )?more simply|simplify (?:it|that)|in simpler (?:terms|words))$/.test(words)) {
    return { kind: 'verbosity', value: 'short' }
  }
  if (/^(?:normal detail|balanced answers?|normal answers?)$/.test(words)) {
    return { kind: 'verbosity', value: 'normal' }
  }
  if (/^(?:switch to|talk to|use|change to) friday$/.test(words)) {
    return { kind: 'switch', speaker: 'friday' }
  }
  if (/^(?:switch to|talk to|use|change to) jarvis$/.test(words)) {
    return { kind: 'switch', speaker: 'jarvis' }
  }
  if (/^(?:repeat that|repeat your answer|say that again|repeat last answer)$/.test(words)) {
    return { kind: 'repeat' }
  }
  if (/^(?:don t call me sir|do not call me sir|stop saying sir|casual address)$/.test(words)) {
    return { kind: 'formal', enabled: false }
  }
  if (/^(?:call me sir|use formal address|formal address)$/.test(words)) {
    return { kind: 'formal', enabled: true }
  }
  return null
}

// Convert visual markdown, units, and engineering symbols into natural spoken text
// without altering what is displayed on screen.
export function formatForSpeech(text: string): string {
  return text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\bdV\/dt\b/g, 'd V by d t')
    .replace(/\bdi\/dt\b/g, 'd i by d t')
    .replace(/\b([0-9.]+)\s*(?:μF|uF)\b/g, '$1 microfarads')
    .replace(/\b([0-9.]+)\s*nF\b/g, '$1 nanofarads')
    .replace(/\b([0-9.]+)\s*pF\b/g, '$1 picofarads')
    .replace(/\b([0-9.]+)\s*mA\b/g, '$1 milliamps')
    .replace(/\b([0-9.]+)\s*(?:kΩ|kOhm\b|kohm\b)/g, '$1 kilohms')
    .replace(/\b([0-9.]+)\s*(?:MΩ|MOhm\b|Mohm\b)/g, '$1 megohms')
    .replace(/\b([0-9.]+)\s*(?:Ω|ohms?\b)/gi, '$1 ohms')
    .replace(/\b([0-9.]+)\s*GHz\b/g, '$1 gigahertz')
    .replace(/\b([0-9.]+)\s*MHz\b/g, '$1 megahertz')
    .replace(/\b([0-9.]+)\s*kHz\b/g, '$1 kilohertz')
    .replace(/\b([0-9.]+)\s*Hz\b/g, '$1 hertz')
    .replace(/\b([0-9.]+)\s*mV\b/g, '$1 millivolts')
    .replace(/\b([0-9.]+)\s*kV\b/g, '$1 kilovolts')
    .replace(/\b([0-9.]+)\s*mW\b/g, '$1 milliwatts')
    .replace(/\b([0-9.]+)\s*kW\b/g, '$1 kilowatts')
    .replace(/\b([0-9.]+)\s*°C\b/g, '$1 degrees Celsius')
    .replace(/\b([0-9.]+)\s*°F\b/g, '$1 degrees Fahrenheit')
    .replace(/\bC\+\+/g, 'C plus plus')
    .replace(/\bVS Code\b/g, 'V S Code')
    .replace(/\bPDF\b/g, 'P D F')
    .replace(/\bURL\b/g, 'U R L')
    .replace(/\bCPU\b/g, 'C P U')
    .replace(/\bGPU\b/g, 'G P U')
    .replace(/\bRAM\b/g, 'ram')
    .replace(/·/g, ',')
    .replace(/\s*≈\s*/g, ' approximately ')
    .replace(/\s*≤\s*/g, ' less than or equal to ')
    .replace(/\s*≥\s*/g, ' greater than or equal to ')
    .replace(/\s*×\s*/g, ' times ')
    .replace(/\s*=\s*/g, ' equals ')
    .replace(/\s+/g, ' ')
    .trim()
}
