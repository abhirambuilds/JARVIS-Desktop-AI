import {detectsWake, isClapAfterName, normalizeSpeech, VoiceGate, type Utterance} from './voice-gate'

export type Speaker = 'michael' | 'george'
export type VoiceStage = 'off' | 'starting' | 'standby' | 'listening' | 'processing' | 'speaking'
export interface VoiceStatus {
  stage: VoiceStage
  mic: boolean
  clap: boolean
  speaker: Speaker
  heard: string
  reply: string
  error: string
  output: boolean
}

export const initialVoice: VoiceStatus = {
  stage: 'off', mic: false, clap: false, speaker: 'michael', heard: '', reply: '', error: '', output: true,
}

function localReply(words: string) {
  if (/^(what time is it|what is the time|time)$/.test(words))
    return 'It is ' + new Intl.DateTimeFormat('en-US', {timeStyle: 'short'}).format(new Date()) + '.'
  if (/^(what day is it|what is the date|today s date|date)$/.test(words))
    return 'Today is ' + new Intl.DateTimeFormat('en-US', {dateStyle: 'full'}).format(new Date()) + '.'
  if (/^(status|system status|how are you)$/.test(words))
    return 'Local voice services are running. Your microphone audio stays on this device.'
  if (/^(hello|hi|hello jarvis|hi jarvis)$/.test(words))
    return 'Hello. Local voice is ready.'
  if (/^(help|what can you do)$/.test(words))
    return 'Ask me for the time, the date, or system status. Say go to sleep when you are done.'
  return 'Try asking for the time, the date, or system status.'
}

async function faceService(path: string, body: BodyInit | null, type: string, signal?: AbortSignal) {
  const result = await fetch('/voice/' + path, {
    method: 'POST', body, signal,
    headers: {Authorization: 'Bearer ' + location.hash.slice(1), 'Content-Type': type},
  })
  if (!result.ok) {
    const info = await result.json().catch(() => null)
    throw Error(info?.detail && info.detail !== 'Internal Server Error' ? info.detail : 'Local voice service could not respond.')
  }
  return result
}

export class VoiceController {
  status = {...initialVoice}
  private capture: AudioContext | null = null
  private stream: MediaStream | null = null
  private node: AudioWorkletNode | null = null
  private setup: AbortController | null = null
  private recognition: AbortController | null = null
  private synthesis: AbortController | null = null
  private player: HTMLAudioElement | null = null
  private audioUrl: string | null = null
  private timer = 0
  private nameEndedAt = -Infinity
  private lastClapAt = -Infinity
  private stopped = false
  private gate = new VoiceGate(clip => { void this.onSpeech(clip) }, at => this.onClap(at))

  constructor(private changed: (status: VoiceStatus) => void) {}

  private patch(change: Partial<VoiceStatus>) {
    this.status = {...this.status, ...change}
    if (!this.stopped) this.changed(this.status)
  }

  async enable() {
    if (this.status.mic || this.setup) return
    this.sleep()
    const request = new AbortController()
    this.setup = request
    this.patch({stage:'starting', error:'', heard:'', reply:''})
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {channelCount: 1, echoCancellation: true, noiseSuppression: false, autoGainControl: true},
        video: false,
      })
      if (request.signal.aborted) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      this.stream = stream
      this.patch({mic:true})
      for (const track of stream.getAudioTracks()) {
        track.onended = () => {this.mute(); this.patch({error:'The microphone disconnected.'})}
      }
      const response = await faceService('ready', null, 'application/json', request.signal)
      const data = await response.json()
      if (request.signal.aborted) return
      const capture = new AudioContext({sampleRate:16000})
      this.capture = capture
      await capture.audioWorklet.addModule('/voice-capture.js')
      if (request.signal.aborted) return
      const source = capture.createMediaStreamSource(stream)
      const node = new AudioWorkletNode(capture, 'jarvis-capture')
      this.node = node
      node.port.onmessage = (event: MessageEvent<Float32Array>) => {
        this.gate.push(event.data, performance.now())
      }
      source.connect(node).connect(capture.destination)
      await capture.resume()
      if (!request.signal.aborted) this.patch({stage:'standby', output:Boolean(data.output)})
    } catch (error) {
      if (!request.signal.aborted) {
        this.mute()
        this.patch({error:error instanceof DOMException ?
          'Microphone unavailable. Check Windows microphone permissions and your input device.' :
          error instanceof Error ? error.message : 'Voice setup failed.'})
      }
    } finally {
      if (this.setup === request) this.setup = null
    }
  }

  mute() {
    this.setup?.abort()
    this.setup = null
    this.stopRecognition()
    this.stopPlayback()
    if (this.node) {
      this.node.port.onmessage = null
      this.node.port.close()
      this.node.disconnect()
      this.node = null
    }
    this.stream?.getTracks().forEach(track => {track.onended=null;track.stop()})
    this.stream = null
    if (this.capture && this.capture.state !== 'closed') void this.capture.close().catch(() => {})
    this.capture = null
    clearTimeout(this.timer)
    this.gate.reset()
    this.patch({stage:'off', mic:false, heard:'', reply:'', error:''})
  }

  setClap(enabled: boolean) {
    this.nameEndedAt = this.lastClapAt = -Infinity
    this.patch({clap:enabled})
  }

  setSpeaker(speaker: Speaker) {
    this.patch({speaker})
  }

  listen() {
    if (!this.status.mic || this.setup) return
    this.stopRecognition()
    this.stopPlayback()
    this.nameEndedAt = -Infinity
    clearTimeout(this.timer)
    this.gate.reset()
    this.patch({stage:'listening', heard:'', reply:'', error:''})
    this.timer = window.setTimeout(() => this.sleep(), 11000)
  }

  sleep() {
    this.stopRecognition()
    this.stopPlayback()
    this.nameEndedAt = this.lastClapAt = -Infinity
    clearTimeout(this.timer)
    this.gate.reset()
    this.patch({stage:this.status.mic ? 'standby' : 'off', heard:'', reply:'', error:''})
  }

  private onClap(now: number) {
    if (!this.status.clap || this.status.stage !== 'standby') return
    this.lastClapAt = now
    if (isClapAfterName(now, this.nameEndedAt)) this.listen()
  }

  private async onSpeech(clip: Utterance) {
    if (this.recognition || this.setup || !this.status.mic) return
    const stage = this.status.stage
    if (stage !== 'standby' && stage !== 'listening' && stage !== 'speaking') return
    const request = new AbortController()
    this.recognition = request
    if (stage === 'listening') {
      clearTimeout(this.timer)
      this.patch({stage:'processing'})
    }
    try {
      const path = stage === 'listening' ? 'recognize' : 'recognize?hint=name'
      const response = await faceService(path, clip.pcm, 'application/octet-stream', request.signal)
      const {text} = await response.json() as {text:string}
      if (request.signal.aborted || this.recognition !== request) return
      this.recognition = null
      const words = normalizeSpeech(text)
      if (stage === 'standby' && this.status.stage === 'standby') {
        if (detectsWake(text)) this.listen()
        else if (this.status.clap && words === 'jarvis') {
          this.nameEndedAt = clip.endedAt
          if (isClapAfterName(this.lastClapAt, this.nameEndedAt)) this.listen()
        }
      }
      if (stage === 'speaking' && this.status.stage === 'speaking' && /^(stop|stop speaking|jarvis stop)$/.test(words)) {
        this.listen()
      }
      if (stage === 'listening') {
        if (!words) {
          this.listen()
          this.patch({error:'No clear words detected. Try the command again.'})
          return
        }
        if (/^(go to sleep|sleep|standby)$/.test(words)) {
          this.sleep()
          this.patch({reply:'Back in standby.'})
          return
        }
        this.patch({heard:text})
        await this.speak(localReply(words))
      }
    } catch (error) {
      if (!request.signal.aborted) this.patch({
        stage:this.status.stage === 'processing' ? 'standby' : this.status.stage,
        error:error instanceof Error ? error.message : 'Recognition failed.',
      })
    } finally {
      if (this.recognition === request) this.recognition = null
    }
  }

  async preview() {
    if (this.setup) return
    this.sleep()
    await this.speak('Hello. I am Jarvis. Local voice is ready.')
  }

  private async speak(text: string) {
    clearTimeout(this.timer)
    this.stopPlayback()
    this.gate.reset()
    this.patch({reply:text, error:''})
    if (!this.status.output) {
      this.patch({stage:this.status.mic ? 'standby' : 'off', error:'Offline voices are missing. Run Setup.cmd.'})
      return
    }
    const request = new AbortController()
    this.synthesis = request
    this.patch({stage:'processing'})
    try {
      const response = await faceService('speak', JSON.stringify({voice:this.status.speaker,text}), 'application/json', request.signal)
      const blob = await response.blob()
      if (request.signal.aborted) return
      this.audioUrl = URL.createObjectURL(blob)
      const player = new Audio(this.audioUrl)
      this.player = player
      player.onended = () => {
        if (this.player !== player) return
        this.stopPlayback()
        this.gate.reset()
        this.patch({stage:this.status.mic ? 'standby' : 'off'})
      }
      player.onerror = () => {
        if (this.player !== player) return
        this.stopPlayback()
        this.patch({stage:this.status.mic ? 'standby' : 'off', error:'Voice playback failed.'})
      }
      this.patch({stage:'speaking'})
      await player.play()
    } catch (error) {
      if (!request.signal.aborted) {
        this.stopPlayback()
        this.patch({stage:this.status.mic ? 'standby' : 'off',
          error:error instanceof Error ? error.message : 'Speech output failed.'})
      }
    }
  }

  private stopRecognition() {
    this.recognition?.abort()
    this.recognition = null
  }

  private stopPlayback() {
    this.synthesis?.abort()
    this.synthesis = null
    if (this.player) {
      this.player.onended = this.player.onerror = null
      this.player.pause()
      this.player.removeAttribute('src')
      this.player = null
    }
    if (this.audioUrl) URL.revokeObjectURL(this.audioUrl)
    this.audioUrl = null
  }

  dispose() {
    this.stopped = true
    this.mute()
  }
}
