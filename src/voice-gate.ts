const frameMs = 20
const silenceFrames = 29
const maxFrames = 294
const preRollFrames = 13

export interface Utterance {
  pcm: ArrayBuffer
  endedAt: number
}

export function normalizeSpeech(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().replace(/\s+/g, ' ')
}

export function wakeCommand(text: string) {
  const phrase = /^(?:hey )?wake up (?:jarvis|jervis|jarves)(?: (.+))?$/.exec(normalizeSpeech(text))
  return phrase ? (phrase[1] ?? '') : null
}

export function isAssistantName(text: string) {
  return /^(jarvis|jervis|jarves)$/.test(normalizeSpeech(text))
}

export function isClapAfterName(clappedAt: number, nameEndedAt: number) {
  return clappedAt >= nameEndedAt + 35 && clappedAt <= nameEndedAt + 2200
}

export class VoiceGate {
  private floor = .003
  private previousRms = 0
  private history: Float32Array[] = []
  private speech: Float32Array[] = []
  private voices = 0
  private silence = 0
  private lastVoiceAt = 0
  private clapCandidate: {at: number; frames: number} | null = null
  private transientUntil = -Infinity

  reset() {
    this.history = []
    this.speech = []
    this.voices = 0
    this.silence = 0
    this.clapCandidate = null
    this.transientUntil = -Infinity
  }

  calibrate() {
    this.reset()
    this.floor = .0015
    this.previousRms = 0
  }

  constructor(private onSpeech: (clip: Utterance) => void, private onClap: (at: number) => void) {}

  push(frame: Float32Array, now: number) {
    let sum = 0
    let high = 0
    let peak = 0
    let previous = frame[0]
    for (const sample of frame) {
      sum += sample * sample
      high += (sample - previous) ** 2
      peak = Math.max(peak, Math.abs(sample))
      previous = sample
    }
    const rms = Math.sqrt(sum / frame.length)
    const threshold = Math.max(.0019, this.floor * (this.speech.length ? 1.65 : 2.65))
    const clapThreshold = Math.max(.023, this.floor * 7)
    const transient = rms > clapThreshold && peak > .075 && peak > rms * 2.1 &&
      high > sum * .46 && this.previousRms < rms * .48
    this.previousRms = rms
    if (rms < threshold) {
      const rate = rms < this.floor ? .035 : .009
      this.floor += (rms - this.floor) * rate
    }

    if (this.clapCandidate) {
      this.clapCandidate.frames++
      if (rms < clapThreshold * .66) {
        if (this.clapCandidate.frames <= 4) this.onClap(this.clapCandidate.at)
        this.clapCandidate = null
      } else if (this.clapCandidate.frames > 4) {
        this.clapCandidate = null
      }
    } else if (transient) {
      this.clapCandidate = {at: now, frames: 0}
      this.transientUntil = now + 75
    }

    // A clap's short tail must not extend the spoken name's end timestamp.
    const voiced = rms > threshold && now > this.transientUntil
    if (!this.speech.length) {
      if (voiced) {
        this.speech = [...this.history, frame]
        this.lastVoiceAt = now
        this.voices = 1
        this.silence = 0
      }
    } else {
      this.speech.push(frame)
      if (voiced) {
        this.lastVoiceAt = now
        this.voices++
        this.silence = 0
      } else {
        this.silence++
      }
      if (this.silence >= silenceFrames || this.speech.length >= maxFrames) {
        const frames = this.speech
        const endedAt = this.lastVoiceAt
        const longEnough = this.voices * frameMs >= 100
        this.speech = []
        this.voices = 0
        this.silence = 0
        if (longEnough) {
          const pcm = new Int16Array(frames.length * frame.length)
          let index = 0
          for (const samples of frames) {
            for (const sample of samples) pcm[index++] = Math.round(Math.min(1, Math.max(-1, sample)) * 32767)
          }
          this.onSpeech({pcm: pcm.buffer, endedAt})
        }
      }
    }
    this.history.push(frame)
    if (this.history.length > preRollFrames) this.history.shift()
    return {rms, voiced}
  }
}
