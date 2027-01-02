import {missionCommand} from './mission.ts'

const frameMs = 20
const silenceFrames = 13
const maxFrames = 760
const preRollFrames = 15
const minFloor = .0012
const maxFloor = .045
const noiseWindowFrames = 35

export interface Utterance {
  pcm: ArrayBuffer
  endedAt: number
  endpointAt?: number
  candidate?: {interrupt:boolean; text:Promise<string | null>}
}

function encode(frames:Float32Array[], padding=0){
  const pcm=new Int16Array((frames.length+padding)*frames[0].length)
  let i=0
  for(const frame of frames)for(const sample of frame)
    pcm[i++]=Math.round(Math.min(1,Math.max(-1,sample))*32767)
  return pcm.buffer
}

export function normalizeSpeech(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().replace(/\s+/g, ' ')
}

export type Speaker = 'jarvis' | 'friday'

export const agents = {
  jarvis: {name:'Jarvis', command:'Systems check', preview:'Jarvis online. Voice interface initialized. Standing by for your command.'},
  friday: {name:'Friday', command:'Daily briefing', preview:'Friday online. Your briefing is ready. Shall we begin?'},
}

const jarvisNames = 'jarvis|jervis|jarves|jar vis|jarvs|jaarvis|jarvest|jarvous|jarvish|jarviz|jharvis|charvis|jarvice|jarvys|jarbis|yarvis'
const fridayNames = 'friday|fri day|fryday|fridey|fright day|fraiday'
const jarvisNamePattern = new RegExp(`^(?:${jarvisNames})$`)
const fridayNamePattern = new RegExp(`^(?:${fridayNames})$`)
const wakeVerb = '(?:wake|make|back|pick|take|break)[\\s-]+up|wakeup|makeup'
const addressPattern = new RegExp(
  `^\\s*((?:(?:hey|hi|hello|okay|ok)[\\s,]+)?(?:${wakeVerb})[\\s,]+|(?:hey|hi|hello|okay|ok)[\\s,]+)?(${jarvisNames}|${fridayNames})(?:\\s+ji)?\\b[\\s,.!?;:-]*(.*)$`,
  'i',
)

export function assistantName(text: string): Speaker | null {
  const name = normalizeSpeech(text).replace(/^(jarvis|friday)(?: \1){1,2}$/,'$1')
  if (jarvisNamePattern.test(name)) return 'jarvis'
  return fridayNamePattern.test(name) ? 'friday' : null
}

// Match an explicit address only. Preserve punctuation and numbers in the actual question.
export function address(text: string, listening = false) {
  const match = addressPattern.exec(text)
  if (!match) return null
  const speaker = assistantName(match[2])
  if (!speaker) return null
  const tail = match[3].trim()
  const command = tail.replace(new RegExp(`^(?:${wakeVerb})\\b[\\s,.!?;:-]*`, 'i'), '')
  if (tail !== command) return {speaker,command}
  const signature = speaker === 'jarvis' ? /^systems? check$/.test(normalizeSpeech(command))
    : normalizeSpeech(command) === 'daily briefing'
  const desktop = /^(?:please )?(?:(?:just )?activate|deactivate|show|hide|list|display|what|what[’\x27]s|whats|who|how|when|why|where|tell me|time|date|cam(?:era)?|skip|normal mode|desktop mode|halo (?:desk|mode)|holo (?:desk|mode)|hallow (?:desk|mode)|hello desk|entity mode|commands?|open|launch|close|exit|quit|remove|switch off|shut down|power off|full ?screen|minimize|maximize|restore|switch (?:back )?to|search|go to|sleep|stand ?by|help|status|ask|type|dictate|draft|new|fresh|compose|write|take|capture|click|photo|picture|selfie|scroll|page|copy|paste|cut|undo|redo|save|refresh|reload|zoom|press|hit|find|bookmark|tab|arrow|make|explain|simplify|say|volume|play|pause|next|previous|background mode|mute|toggle mute|retry camera|study screen|study panel|read my screen|what is on my screen|train gestures|gesture practice|practice gestures|calibrate|right hand|left hand|print preview|snap|lock panel|unlock panel|start|stop|be quiet|repeat|cancel|confirm|yes|yeah|yep|ok|okay|sure|no)(?:\s|[.!?]*$)/i.test(command)
  if (!match[1] && !signature && !desktop && !(listening && command) && !missionCommand(command)) return null
  return {speaker, command}
}

export function stopCommand(text: string, _speaker: Speaker) {
  const words = normalizeSpeech(text)
  if (!words) return false
  const named = address(words, true)
  const candidate = (named?.command ?? words)
    .replace(/^(?:(?:hey|hi|hello|okay|ok|hold on|wait|no|please|just) )+/, '')
    .replace(/ (?:please|now|right now)$/, '')
    .trim()
  const names = `(?:${jarvisNames}|${fridayNames})`
  return new RegExp(
    `^(?:stop(?: (?:speaking|talking|it|now))?(?: ${names})?|${names} stop(?: (?:speaking|talking|now))?|be quiet(?: ${names})?|quiet(?: ${names})?|shut up(?: ${names})?|that s enough|thats enough|enough(?: ${names})?)$`,
  ).test(candidate)
}

export function isSelfEcho(heard: string, spoken: string) {
  const heardWords = normalizeSpeech(heard)
  const spokenWords = normalizeSpeech(spoken)
  if (!heardWords || !spokenWords) return false
  // Always honor an explicit addressed interruption unless the assistant literally spoke it.
  if (address(heard, true) && !spokenWords.includes(heardWords)) return false
  if (heardWords.length >= 4 && spokenWords.includes(heardWords)) return true
  const heardTokens = heardWords.split(' ')
  if (heardTokens.length < 2) return false
  const spokenSet = new Set(spokenWords.split(' '))
  const matched = heardTokens.filter(token => spokenSet.has(token)).length
  return matched / heardTokens.length >= 0.7
}

export function isClapAfterName(clappedAt: number, nameEndedAt: number) {
  return clappedAt >= nameEndedAt + 35 && clappedAt <= nameEndedAt + 2200
}

export function isClapBeforeName(clappedAt: number, nameEndedAt: number) {
  return clappedAt >= nameEndedAt - 3000 && clappedAt < nameEndedAt + 35
}

export class VoiceGate {
  private floor = .003
  private previousRms = 0
  private windowMin = Infinity
  private windowMax = 0
  private windowFrames = 0
  private onset = 0
  private history: Float32Array[] = []
  private speech: Float32Array[] = []
  private voices = 0
  private silence = 0
  private lastVoiceAt = 0
  private clapCandidate: {at: number; frames: number} | null = null
  private transientUntil = -Infinity
  private candidate?: Utterance['candidate']
  private preview?: AbortController
  private discardPreview(){
    this.preview?.abort()
    this.preview=undefined
    this.candidate=undefined
  }

  reset() {
    this.discardPreview()
    this.history = []
    this.speech = []
    this.voices = 0
    this.silence = 0
    this.onset = 0
    this.clapCandidate = null
    this.transientUntil = -Infinity
  }

  calibrate() {
    this.reset()
    this.floor = .0015
    this.previousRms = 0
    this.windowMin = Infinity
    this.windowMax = 0
    this.windowFrames = 0
  }

  // Feed Silero-rejected clips back so steady fans/AC noise raise the gate floor.
  observeNoise(pcm: ArrayBuffer) {
    const samples = new Int16Array(pcm)
    const frameSize = 320
    if (samples.length < frameSize * 2) return
    const rmsList: number[] = []
    for (let offset = 0; offset + frameSize <= samples.length; offset += frameSize) {
      let sum = 0
      for (let i = offset; i < offset + frameSize; i++) {
        const value = samples[i] / 32768
        sum += value * value
      }
      rmsList.push(Math.sqrt(sum / frameSize))
    }
    rmsList.sort((a, b) => a - b)
    const estimate = rmsList[Math.floor(rmsList.length * 0.25)]
    if (estimate > this.floor) {
      this.floor = Math.min(maxFloor, this.floor + (estimate - this.floor) * 0.35)
    }
  }

  private onSpeech: (clip: Utterance) => void
  private onClap: (at: number) => void

  private speculate?: (pcm:ArrayBuffer, interrupt:boolean, signal:AbortSignal)=>Promise<string|null>
  constructor(onSpeech: (clip: Utterance) => void, onClap: (at: number) => void, speculate?: VoiceGate['speculate']) {
    this.speculate=speculate
    this.onSpeech = onSpeech
    this.onClap = onClap
  }

  push(frame: Float32Array, now: number, interrupt = false) {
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
    const threshold = Math.max(.0018, this.floor * (this.speech.length ? 1.62 : 2.35))
    const clapThreshold = Math.max(.023, this.floor * 7)
    const transient = rms > clapThreshold && peak > .075 && peak > rms * 2.1 &&
      high > sum * .46 && this.previousRms < rms * .48
    // Ignore isolated soft keyboard clicks when idle without dropping Indian English plosives (/p/ /t/ /k/).
    const keyClick = !this.speech.length && rms > threshold && peak > rms * 2.8 &&
      high > sum * .58 && this.previousRms < rms * .42
    this.previousRms = rms

    // Minimum-statistics tracking adapts upward to steady fans/hum without following speech.
    if (rms < this.windowMin) this.windowMin = rms
    if (rms > this.windowMax) this.windowMax = rms
    this.windowFrames++
    if (this.windowFrames >= noiseWindowFrames) {
      if (this.windowMin > this.floor) {
        // Low peak-to-floor ratio over 700 ms indicates stationary fan/AC noise rather than speech.
        const stationary = this.windowMax / Math.max(this.windowMin, 1e-6) < 3.0
        const rate = stationary ? .65 : (this.speech.length ? .05 : .25)
        this.floor = Math.min(maxFloor, this.floor + (this.windowMin - this.floor) * rate)
      }
      this.windowMin = Infinity
      this.windowMax = 0
      this.windowFrames = 0
    }
    if (rms < threshold) {
      const rate = rms < this.floor ? .035 : .009
      this.floor = Math.max(minFloor, Math.min(maxFloor, this.floor + (rms - this.floor) * rate))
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
    const voiced = rms > threshold && now > this.transientUntil && !keyClick
    if (!this.speech.length) {
      if (voiced) {
        this.onset++
        // Require 2 consecutive voiced frames (40 ms) to reject brief clicks; pre-roll keeps onset.
        if (this.onset >= 2) {
          this.speech = [...this.history, frame]
          this.lastVoiceAt = now
          this.voices = this.onset
          this.silence = 0
          this.onset = 0
        }
      } else {
        this.onset = 0
      }
    } else {
      this.speech.push(frame)
      if (voiced) {
        this.discardPreview()
        this.lastVoiceAt = now
        this.voices++
        this.silence = 0
      } else {
        this.silence++
      }
      // Adaptive silence tail: crisp for short commands, more patient on medium/long hesitant queries.
      const silenceLimit = interrupt ? 9 : (this.speech.length > 130 ? 28 : this.speech.length > 55 ? 20 : silenceFrames)
      // Decode during the existing endpoint wait. A resumed word invalidates
      // the result. No candidate reaches command handling before the endpoint.
      if(this.speculate && this.silence===6 && this.voices>=8 && this.speech.length<=175){
        this.preview=new AbortController()
        const text=this.speculate(encode(this.speech,silenceLimit-6),interrupt,this.preview.signal).catch(()=>null)
        this.candidate={interrupt,text}
      }
      if (this.silence >= silenceLimit || this.speech.length >= maxFrames) {
        const frames = this.speech
        const endedAt = this.lastVoiceAt
        const longEnough = this.voices * frameMs >= 100
        this.speech = []
        this.voices = 0
        this.silence = 0
        const candidate=this.candidate
        this.candidate=undefined
        this.preview=undefined
        if(longEnough)this.onSpeech({pcm:encode(frames),endedAt,endpointAt:now,candidate})
      }
    }
    this.history.push(frame)
    if (this.history.length > preRollFrames) this.history.shift()
    return {rms, voiced}
  }
}
