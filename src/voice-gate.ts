const frameMs = 20
const silenceFrames = 22
const maxFrames = 294
const preRollFrames = 7

export interface Utterance {
  pcm: ArrayBuffer
  endedAt: number
}

export function normalizeSpeech(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().replace(/\s+/g, ' ')
}

export function detectsWake(text: string) {
  return normalizeSpeech(text) === 'wake up jarvis'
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

  reset() {
    this.history = []
    this.speech = []
    this.voices = 0
    this.silence = 0
    this.clapCandidate = null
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
    const threshold = Math.max(.006, this.floor * 3.7)
    const clapThreshold = Math.max(.023, this.floor * 7)
    const transient = rms > clapThreshold && peak > .075 && peak > rms * 2.1 &&
      high > sum * .46 && this.previousRms < rms * .29
    this.previousRms = rms
    if (rms < threshold) this.floor = this.floor * .985 + rms * .015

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
    }

    const voiced = rms > threshold && !transient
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
  }
}
