import {address, agents, assistantName, isClapAfterName, normalizeSpeech, stopCommand,
  VoiceGate, type Speaker, type Utterance} from './voice-gate'
import {deskAction, type DeskAction} from './desk-commands'
import {localRequest, routingApi, type RouteResult} from './routing'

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
  previewActions: boolean
  latency?: number
}

export const initialVoice: VoiceStatus = {
  stage: 'off', mic: false, clap: false, speaker: 'jarvis', heard: '', reply: '', error: '', output: true,
  inputDetected: false, deviceName: '', selectedInput: '', inputs: [], wakeStatus: '',
  previewActions: false,
}

function localReply(words: string, status: VoiceStatus) {
  const {speaker, clap} = status
  const {name, command} = agents[speaker]
  const now = new Date()
  const time = new Intl.DateTimeFormat('en-US', {timeStyle:'short'}).format(now)
  const date = new Intl.DateTimeFormat('en-US', {dateStyle:'full'}).format(now)
  if (/^(systems? check|run (a )?systems? check)$/.test(words))
    return speaker === 'jarvis'
      ? 'Systems check complete. Microphone active. Local recognition online. Clap detection is ' + (clap ? 'enabled.' : 'disabled.')
      : 'Say Wake up Jarvis, systems check to run diagnostics.'
  if (/^((give me (my |a )?)?daily briefing|brief me)$/.test(words))
    return speaker === 'friday'
      ? 'Daily briefing. Today is ' + date + '. Local time is ' + time + '.'
      : 'Say Wake up Friday, daily briefing for the date and local time.'
  if (/^(hello|hi|who are you|what s your name|what is your name)$/.test(words) || words === 'hello ' + speaker || words === 'hi ' + speaker)
    return speaker === 'jarvis' ? 'I am Jarvis. Standing by for your command.' : 'I am Friday. How can I help?'
  if (/^(help|what can you do)$/.test(words))
    return name + ' here. Try ' + command + ', open Calculator, open study material, or search Google for a topic. Say go to sleep to return to standby.'
  if (/^(what time is it|what is the time|time)$/.test(words)) return 'It is ' + time + '.'
  if (/^(what day is it|what is the date|today s date|date)$/.test(words)) return 'Today is ' + date + '.'
  if (/^(status|system status|how are you)$/.test(words))
    return 'Local voice services are running. Your microphone audio stays on this device.'
  return null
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
  private interrupt: AbortController | null = null
  private endedAt = 0
  private synthesis: AbortController | null = null
  private reasoning: AbortController | null = null
  private player: HTMLAudioElement | null = null
  private audioUrl: string | null = null
  private timer = 0
  private nameEndedAt = -Infinity
  private lastClapAt = -Infinity
  private stopped = false
  private pending: Utterance[] = []
  private clapSpeaker: Speaker | null = null
  private clapTimer = 0
  private gate = new VoiceGate(clip => { void this.onSpeech(clip) }, at => this.onClap(at))

  constructor(private changed: (status: VoiceStatus) => void,
              private signal: (level: number, voiced: boolean) => void = () => {},
              private ui: (action:DeskAction|'wake'|'sleep')=>void = ()=>{}) {}

  continuous = false

  private cue() {
    // Brief nonverbal feedback while the screen is out of sight.
    const ctx=this.capture
    if(!ctx || ctx.state!=='running') return
    const tone=ctx.createOscillator(),volume=ctx.createGain(),t=ctx.currentTime
    tone.frequency.setValueAtTime(640,t)
    tone.frequency.exponentialRampToValueAtTime(1280,t+.066)
    volume.gain.setValueAtTime(0,t)
    volume.gain.linearRampToValueAtTime(.035,t+.008)
    volume.gain.exponentialRampToValueAtTime(.0001,t+.075)
    tone.connect(volume).connect(ctx.destination)
    tone.start(t)
    tone.stop(t+.08)
  }

  private timing() {
    if (!this.endedAt) return
    this.patch({latency:Math.round(performance.now()-this.endedAt)})
    this.endedAt=0
  }

  private async checkStop(clip:Utterance) {
    if (this.interrupt) return
    const request = new AbortController()
    this.interrupt=request
    try {
      const res=await requestVoice('recognize?hint=stop',clip.pcm,'application/octet-stream',request.signal)
      const {text}=await res.json()
      if (!request.signal.aborted && stopCommand(text,this.status.speaker)) {
        this.listen()
        this.endedAt=clip.endedAt
        this.timing()
      }
    } catch {
      // Don't interrupt a working reply on a failed barge-in check.
    } finally {
      if (this.interrupt===request) this.interrupt=null
    }
  }

  private patch(change: Partial<VoiceStatus>) {
    this.status = {...this.status, ...change}
    if (!this.stopped) this.changed(this.status)
  }

  async enable() {
    if (this.status.mic || this.setup) return
    this.sleep()
    const request = new AbortController()
    this.setup = request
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
        const {rms,voiced}=this.gate.push(event.data, performance.now(),this.status.stage==='processing'||this.status.stage==='speaking')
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
      this.cue()
      this.drainPending()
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
    this.signal(0,false)
    this.patch({stage:'off', mic:false, heard:'', reply:'', error:'', inputDetected:false, wakeStatus:''})
  }

  setClap(enabled: boolean) {
    this.clearClap()
    this.patch({clap:enabled, wakeStatus:""})
    for (const track of this.stream?.getAudioTracks() ?? []) {
      void track.applyConstraints?.({noiseSuppression:!enabled}).catch(()=>{})
    }
  }

  setSpeaker(speaker: Speaker) {
    if (speaker === this.status.speaker || this.setup) return
    this.sleep()
    this.patch({speaker})
  }

  selectInput(id: string) {
    const restart = this.status.mic || this.setup !== null
    if (restart) this.mute()
    this.patch({selectedInput:id})
    if (restart) void this.enable()
  }

  listen(keepCapture = false) {
    if (!this.status.mic || this.setup) return
    if (!keepCapture) {
      this.stopRecognition()
      this.gate.reset()
    }
    this.stopPlayback()
    this.clearClap()
    clearTimeout(this.timer)
    this.patch({stage:'listening', heard:'', reply:'', error:'', wakeStatus:''})
    if (!this.continuous) this.timer = window.setTimeout(() => this.sleep(), 20000)
  }

  sleep() {
    this.stopRecognition()
    this.stopPlayback()
    clearTimeout(this.timer)
    this.gate.reset()
    this.patch({stage:this.status.mic ? 'standby' : 'off', heard:'', reply:'', error:'', wakeStatus:''})
  }

  private clearClap() {
    clearTimeout(this.clapTimer)
    this.nameEndedAt = this.lastClapAt = -Infinity
    this.clapSpeaker = null
  }

  private onClap(now: number) {
    if (!this.status.clap || !['standby','starting'].includes(this.status.stage)) return
    this.lastClapAt = now
    if (this.clapSpeaker && isClapAfterName(now, this.nameEndedAt)) {
      this.ui('wake')
      this.patch({speaker:this.clapSpeaker})
      this.listen(true)
    }
  }

  private drainPending() {
    if (this.recognition || this.setup) return
    if (!['standby','listening'].includes(this.status.stage)) this.pending = []
    const clip = this.pending.shift()
    if (clip) void this.onSpeech(clip)
  }

  private async onSpeech(clip: Utterance) {
    if (!this.status.mic) return
    if (this.status.stage==='speaking' || this.status.stage==='processing') {
      await this.checkStop(clip)
      return
    }
    if (this.setup || this.recognition) {
      // A command can finish while the recognizer is still checking the wake phrase.
      if (this.setup || this.status.stage === 'standby') {
        this.pending.push(clip)
        if (this.pending.length > 2) this.pending.shift()
      }
      return
    }
    const stage = this.status.stage
    if (stage !== 'standby' && stage !== 'listening') return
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
      this.endedAt=clip.endedAt
      if (stage === 'standby' && this.status.stage === 'standby') {
        const wake = address(text)
        const name = assistantName(text)
        if (wake) {
          this.ui('wake')
          this.patch({speaker:wake.speaker})
          this.listen(true)
          if (!wake.command) {this.cue();this.timing()}
          if (wake.command) await this.respond(normalizeSpeech(wake.command), wake.command)
        } else if (this.status.clap && name) {
          this.nameEndedAt = clip.endedAt
          this.clapSpeaker = name
          clearTimeout(this.clapTimer)
          if (isClapAfterName(this.lastClapAt, this.nameEndedAt)) this.onClap(this.lastClapAt)
          else {
            this.patch({wakeStatus:agents[name].name + ' heard. Clap once to wake.'})
            this.clapTimer = window.setTimeout(() => {
              this.clearClap()
              this.patch({wakeStatus:''})
            }, Math.max(0, clip.endedAt + 2200 - performance.now()))
          }
        } else {
          this.clearClap()
          this.patch({wakeStatus:words ? 'Wake phrase not matched. Try again or press Talk.' :
            'Sound detected, but the words were unclear. Try moving closer to the mic.'})
        }
      }
      if (stage === 'listening') {
        const named = address(text, true)
        if (named) this.patch({speaker:named.speaker})
        if (!words || named?.command === '') {
          this.listen()
          if (!words) this.patch({error:'No clear words detected. Try the command again.'})
          return
        }
        const command = named?.command ?? text
        await this.respond(normalizeSpeech(command), command)
      }
    } catch (error) {
      if (!request.signal.aborted) this.patch({
        stage:stage === 'listening' ? 'standby' : this.status.stage,
        wakeStatus:'',
        error:error instanceof Error ? error.message : 'Recognition failed.',
      })
    } finally {
      if (this.recognition === request) this.recognition = null
      if (!request.signal.aborted) this.drainPending()
    }
  }

  setPreviewActions(enabled:boolean) {
    this.patch({previewActions:enabled})
  }

  async targets(): Promise<string[]> {
    return (await requestVoice('targets',null,'application/json')).json()
  }

  async runCommand(text:string) {
    if (this.setup || this.status.stage==='processing' || !text.trim()) return
    this.sleep()
    this.endedAt=0
    await this.respond(normalizeSpeech(text), text.trim(), true)
  }

  private async respond(words: string, text: string, typed=false) {
    this.pending = []
    if (stopCommand(words,this.status.speaker)) {
      this.listen()
      this.timing()
      return
    }
    const action = deskAction(words)
    if (action) {
      if(action==='hide' && !this.status.mic){
        this.patch({reply:'Enable the microphone or run Start Hands-Free.cmd before using background mode.'})
        return
      }
      if (this.status.previewActions && ['halo','hide'].includes(action)) {
        this.patch({stage:this.status.mic?'standby':'off', reply:'Preview only. '+text})
        return
      }
      this.ui(action)
      if(action==='halo' || action==='normal' || action==='hide')this.cue()
      if (action==='mute') this.mute()
      else if (action==='hide') this.sleep()
      else this.listen(true)
      this.timing()
      return
    }
    if (/^(go to sleep|sleep|standby|stand by)$/.test(words)) {
      this.ui('sleep')
      this.sleep()
      this.patch({reply:'Back in standby.'})
      return
    }
    const reply = typed ? null : localReply(words, this.status)
    if (reply) {
      this.patch({heard:text})
      await this.speak(reply)
      return
    }
    clearTimeout(this.timer)
    const request = new AbortController()
    this.reasoning = request
    this.patch({heard:text,stage:'processing',error:'',reply:''})
    try {
      const response = await requestVoice('command',
        JSON.stringify({text,preview:this.status.previewActions}), 'application/json', request.signal)
      const action = await response.json() as {kind:string;message?:string}
      if (request.signal.aborted) return
      if (action.kind!=='question' || typed) {
        const message = action.kind==='picker' ? await window.jarvis.openStudyFile() :
          action.message ?? 'Try “Open Calculator” or “Search Google for Kirchhoff’s laws”.'
        if (request.signal.aborted) return
        this.reasoning = null
        this.timing()
        if (typed || action.kind==='picker') {
          this.patch({stage:this.status.mic?'standby':'off',reply:message})
        } else {
          await this.speak(message.length<=240 ? message : 'Preview only. Review the search in the voice panel.')
        }
        return
      }
      const outcome = await routingApi<RouteResult>('run',localRequest(text, this.status.speaker),request.signal,
        reply=>{if (!request.signal.aborted && reply) {this.patch({reply});this.timing()}})
      if (request.signal.aborted) return
      this.reasoning = null
      if (!outcome.result) {
        this.patch({stage:'standby',reply:'',error:outcome.reason})
        return
      }
      const {answer,steps}=outcome.result
      const fullReply=steps.length ? [answer,...steps].join(' ') : answer
      await this.speak(fullReply)
    } catch(error) {
      if (!request.signal.aborted) this.patch({
        stage:this.status.mic?'standby':'off',reply:'',error:error instanceof Error ? error.message : 'Local request failed.',
      })
    } finally {
      if (this.reasoning === request) this.reasoning=null
    }
  }

  async preview() {
    if (this.setup) return
    this.sleep()
    await this.speak(agents[this.status.speaker].preview)
  }

  private async speak(text: string) {
    clearTimeout(this.timer)
    this.stopPlayback()
    this.gate.reset()
    this.patch({reply:text, error:''})
    this.timing()
    if (!this.status.output) {
      this.patch({stage:this.status.mic ? 'standby' : 'off', error:'Offline voices are missing. Run Setup.cmd.'})
      return
    }
    const request = new AbortController()
    this.synthesis = request
    this.patch({stage:'processing'})
    try {
      const spoken = text.length <= 240 ? text :
        text.slice(0,198).replace(/\s+\S*$/,'') + '. The full reply is in the voice panel.'
      const response = await requestVoice('speak', JSON.stringify({voice:this.status.speaker,text:spoken}), 'application/json', request.signal)
      const blob = await response.blob()
      if (request.signal.aborted) return
      this.audioUrl = URL.createObjectURL(blob)
      const player = new Audio(this.audioUrl)
      this.player = player
      player.onended = () => {
        if (this.player !== player) return
        this.stopPlayback()
        this.gate.reset()
        if (this.status.mic) {
          this.patch({stage:'listening'})
          if (!this.continuous) this.timer=window.setTimeout(()=>this.sleep(),20000)
        } else this.patch({stage:'off'})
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
    this.pending = []
    this.clearClap()
    this.interrupt?.abort()
    this.interrupt=null
    this.reasoning?.abort()
    this.reasoning = null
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
