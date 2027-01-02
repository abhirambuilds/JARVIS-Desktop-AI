// Prompt 221 & 222 — Honest 6-combination (JARVIS|FRIDAY) x (en-IN|te-IN|ta-IN) voice capability matrix.
import type { LocaleId, ProviderStatus } from './contract.ts'
import type { Speaker } from '../voice-gate.ts'

export interface VoiceProfile {
  speaker: Speaker
  locale: LocaleId
  status: ProviderStatus
  provider: string
  voiceId: string
  rate: number
  pitchHint: string
  pauseMs: number
  note: string
}

export function getVoiceMatrix(installed: { kokoroEn: boolean; teTts: boolean; taTts: boolean } = { kokoroEn: true, teTts: false, taTts: false }): VoiceProfile[] {
  return [
    { speaker: 'jarvis', locale: 'en-IN', status: installed.kokoroEn ? 'ready' : 'missing-pack', provider: 'Kokoro v1.0 ONNX', voiceId: 'bm_george (original tuned)', rate: 1.0, pitchHint: 'warm-low-baritone', pauseMs: 180, note: 'Installed local English voice.' },
    { speaker: 'friday', locale: 'en-IN', status: installed.kokoroEn ? 'ready' : 'missing-pack', provider: 'Kokoro v1.0 ONNX', voiceId: 'af_bella (original tuned)', rate: 1.02, pitchHint: 'clear-mid-alto', pauseMs: 150, note: 'Installed local English voice.' },
    { speaker: 'jarvis', locale: 'te-IN', status: installed.teTts ? 'ready' : 'missing-pack', provider: 'Indic Parler-TTS (880M) / Windows te-IN', voiceId: 'te-male-pending', rate: 0.96, pitchHint: 'calm-low', pauseMs: 210, note: installed.teTts ? 'Installed native Telugu voice.' : 'Not installed — will NOT misuse English Kokoro voice.' },
    { speaker: 'friday', locale: 'te-IN', status: installed.teTts ? 'ready' : 'missing-pack', provider: 'Indic Parler-TTS (880M) / Windows te-IN', voiceId: 'te-female-pending', rate: 0.99, pitchHint: 'clear-friendly', pauseMs: 180, note: installed.teTts ? 'Installed native Telugu voice.' : 'Not installed — will NOT misuse English Kokoro voice.' },
    { speaker: 'jarvis', locale: 'ta-IN', status: installed.taTts ? 'ready' : 'missing-pack', provider: 'Indic Parler-TTS (880M) / Windows ta-IN', voiceId: 'ta-male-pending', rate: 0.96, pitchHint: 'calm-low', pauseMs: 210, note: installed.taTts ? 'Installed native Tamil voice.' : 'Not installed — will NOT misuse English Kokoro voice.' },
    { speaker: 'friday', locale: 'ta-IN', status: installed.taTts ? 'ready' : 'missing-pack', provider: 'Indic Parler-TTS (880M) / Windows ta-IN', voiceId: 'ta-female-pending', rate: 0.99, pitchHint: 'clear-friendly', pauseMs: 180, note: installed.taTts ? 'Installed native Tamil voice.' : 'Not installed — will NOT misuse English Kokoro voice.' },
  ]
}
