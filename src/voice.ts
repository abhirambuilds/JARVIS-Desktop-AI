import {isAssistantName, isClapAfterName, normalizeSpeech, VoiceGate, wakeCommand, type Utterance} from './voice-gate'

export type Speaker = 'command' | 'aura' | 'command_uk' | 'michael' | 'george'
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
  inputDetected: boolean
  deviceName: string
  selectedInput: string
  inputs: {id: string; label: string}[]
  wakeStatus: string
}

export const initialVoice: VoiceStatus = {
  stage: 'off', mic: false, clap: false, speaker: 'command', heard: '', reply: '', error: '', output: true,
  inputDetected: false, deviceName: '', selectedInput: '', inputs: [], wakeStatus: '',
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

async function requestVoice(path: string, body: BodyInit | null, type: string, signal?: AbortSignal) {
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
  private pendingWake: Utterance | null = null
  private gate = new VoiceGate(clip => { void this.onSpeech(clip) }, at => this.onClap(at))

  constructor(private changed: (status: VoiceStatus) => void,
              private signal: (level: number, voiced: boolean) => void = () => {}) {}

  private patch(change: Partial<VoiceStatus>) {
    this.status = {...this.status, ...change}
    if (!this.stopped) this.changed(this.status)
  }

  async enable() {
    if (this.status.mic || this.setup) return
    this.sleep()
    const request = new AbortController()
    this.setup = request
    this.pendingWake = null
    this.gate.calibrate()
    this.patch({stage:'starting', error:'', heard:'', reply:'', inputDetected:false, wakeStatus:''})
    try {
      const selection = this.status.selectedInput
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1, echoCancellation: true, noiseSuppression: !this.status.clap, autoGainControl: true,
          ...(selection ? {deviceId:{exact:selection}} : {}),
        },
        video: false,
      })
      if (request.signal.aborted) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      this.stream = stream
      this.patch({mic:true, deviceName:stream.getAudioTracks()[0]?.label || 'Default microphone'})
      for (const track of stream.getAudioTracks()) {
        track.onended = () => {this.mute(); this.patch({error:'The microphone disconnected.'})}
      }
      void navigator.mediaDevices.enumerateDevices().then(devices=>{
        if (!request.signal.aborted && this.stream===stream) {
          const inputs=devices.filter(device=>device.kind==='audioinput' && device.deviceId && device.deviceId!=='default')
            .map((device,index)=>({id:device.deviceId,label:device.label||'Microphone '+(index+1)}))
          this.patch({inputs})
        }
      }).catch(()=>{})
      const capture = new AudioContext({sampleRate:16000})
      this.capture = capture
      await capture.audioWorklet.addModule('/voice-capture.js')
      if (request.signal.aborted) return
      const source = capture.createMediaStreamSource(stream)
      const node = new AudioWorkletNode(capture, 'jarvis-capture')
      this.node = node
      node.port.onmessage = (event: MessageEvent<Float32Array>) => {
        const {rms,voiced}=this.gate.push(event.data, performance.now())
        if (!this.status.inputDetected && rms >= .002)
          this.patch({inputDetected:true})
        const level=Math.min(1,Math.sqrt(Math.max(0,rms-.0008))*3.5)
        this.signal(level,voiced)
      }
      source.connect(node).connect(capture.destination)
      await capture.resume()
      if (request.signal.aborted) return
      const response = await requestVoice('ready', null, 'application/json', request.signal)
      const data = await response.json()
      if (request.signal.aborted) return
      this.setup = null
      this.patch({stage:'standby', output:Boolean(data.output)})
      const earlyWake = this.pendingWake
      this.pendingWake = null
      if (earlyWake) void this.onSpeech(earlyWake)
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
    this.pendingWake = null
    this.signal(0,false)
    this.patch({stage:'off', mic:false, heard:'', reply:'', error:'', inputDetected:false, wakeStatus:''})
  }

  setClap(enabled: boolean) {
    this.nameEndedAt = this.lastClapAt = -Infinity
    this.patch({clap:enabled})
    for (const track of this.stream?.getAudioTracks() ?? []) {
      void track.applyConstraints?.({noiseSuppression:!enabled}).catch(()=>{})
    }
  }

  setSpeaker(speaker: Speaker) {
    this.patch({speaker})
  }

  selectInput(id: string) {
    const restart = this.status.mic || this.setup !== null
    if (restart) this.mute()
    this.patch({selectedInput:id})
    if (restart) void this.enable()
  }

  listen() {
    if (!this.status.mic || this.setup) return
    this.stopRecognition()
    this.stopPlayback()
    this.nameEndedAt = -Infinity
    clearTimeout(this.timer)
    this.gate.reset()
    this.patch({stage:'listening', heard:'', reply:'', error:'', wakeStatus:''})
    this.timer = window.setTimeout(() => this.sleep(), 11000)
  }

  sleep() {
    this.stopRecognition()
    this.stopPlayback()
    this.nameEndedAt = this.lastClapAt = -Infinity
    clearTimeout(this.timer)
    this.gate.reset()
    this.patch({stage:this.status.mic ? 'standby' : 'off', heard:'', reply:'', error:'', wakeStatus:''})
  }

  private onClap(now: number) {
    if (!this.status.clap || !['standby','starting'].includes(this.status.stage)) return
    this.lastClapAt = now
    if (isClapAfterName(now, this.nameEndedAt)) this.listen()
  }

  private async onSpeech(clip: Utterance) {
    if (this.recognition || !this.status.mic) return
    if (this.setup) {
      this.pendingWake = clip
      return
    }
    const stage = this.status.stage
    if (stage !== 'standby' && stage !== 'listening' && stage !== 'speaking') return
    const request = new AbortController()
    this.recognition = request
    if (stage === 'standby') this.patch({wakeStatus:'Checking wake phrase…'})
    if (stage === 'listening') {
      clearTimeout(this.timer)
      this.patch({stage:'processing'})
    }
    try {
      const path = stage === 'listening' ? 'recognize' : 'recognize?hint=name'
      const response = await requestVoice(path, clip.pcm, 'application/octet-stream', request.signal)
      const {text} = await response.json() as {text:string}
      if (request.signal.aborted || this.recognition !== request) return
      this.recognition = null
      const words = normalizeSpeech(text)
      if (stage === 'standby' && this.status.stage === 'standby') {
        const command = wakeCommand(text)
        if (command !== null) {
          this.listen()
          if (command) await this.respond(command, command)
        } else if (this.status.clap && isAssistantName(text)) {
          this.nameEndedAt = clip.endedAt
          if (isClapAfterName(this.lastClapAt, this.nameEndedAt)) this.listen()
          else this.patch({wakeStatus:'Name heard. Clap once to wake.'})
        } else {
          this.patch({wakeStatus:words ? 'Wake phrase not matched. Try again or press Talk.' :
            'Sound detected, but the words were unclear. Try moving closer to the mic.'})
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
        await this.respond(words, text)
      }
    } catch (error) {
      if (!request.signal.aborted) this.patch({
        stage:this.status.stage === 'processing' ? 'standby' : this.status.stage,
        wakeStatus:'',
        error:error instanceof Error ? error.message : 'Recognition failed.',
      })
    } finally {
      if (this.recognition === request) this.recognition = null
    }
  }

  private async respond(words: string, text: string) {
    if (/^(go to sleep|sleep|standby)$/.test(words)) {
      this.sleep()
      this.patch({reply:'Back in standby.'})
      return
    }
    this.patch({heard:text})
    await this.speak(localReply(words))
  }

  async preview() {
    if (this.setup) return
    this.sleep()
    const name=this.status.speaker==='aura'?'Aura':'Jarvis'
    await this.speak(name + ' online. All systems ready. Standing by for your command.')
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
      const response = await requestVoice('speak', JSON.stringify({voice:this.status.speaker,text}), 'application/json', request.signal)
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
