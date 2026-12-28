import {address, agents, assistantName, isClapAfterName, isClapBeforeName, isSelfEcho, normalizeSpeech, stopCommand,
  VoiceGate, type Speaker, type Utterance} from './voice-gate'
import {clockReply} from './clock'
import {safeMathReply, unsupportedRealtimeReply} from './local-math'
import {type PendingApproval} from './approval'
import {
  AcknowledgementPicker,
  clampSpeed,
  conversationCommand,
  defaultPreferences,
  formatForSpeech,
  timeGreeting,
  type SpeechPreferences,
} from './personality'
import {TaskFlow} from './tasks'
import {deskAction, type DeskAction} from './desk-commands'
import {localRequest, routingApi, type RouteResult} from './routing'
import {sfx} from './sfx'

export type VoiceStage = 'off' | 'starting' | 'standby' | 'listening' | 'processing' | 'speaking'
export interface VoiceStatus {
  stage: VoiceStage
  mic: boolean
  clap: boolean
  sfxEnabled: boolean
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
  pendingApproval: PendingApproval | null
  interrupted: boolean
  latency?: number
  audioLatency?: number
}

export const initialVoice: VoiceStatus = {
  stage: 'off', mic: false, clap: false, sfxEnabled: true, speaker: 'jarvis', heard: '', reply: '', error: '', output: true,
  inputDetected: false, deviceName: '', selectedInput: '', inputs: [], wakeStatus: '',
  previewActions: false, pendingApproval: null, interrupted: false,
}

type WavEnvelope = {values: Float32Array; stepSec: number}

async function computeWavEnvelope(blob: Blob): Promise<WavEnvelope | null> {
  try {
    const buf = await blob.arrayBuffer()
    if (buf.byteLength < 44) return null
    const view = new DataView(buf)
    // Walk RIFF chunks safely to locate fmt and data.
    let rate = 16000
    let offset = 12
    let dataStart = -1
    let dataLen = 0
    while (offset + 8 <= buf.byteLength) {
      const id = String.fromCharCode(
        view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3),
      )
      const size = view.getUint32(offset + 4, true)
      if (id === 'fmt ' && size >= 16 && offset + 24 <= buf.byteLength) {
        rate = view.getUint32(offset + 12, true) || 16000
      } else if (id === 'data') {
        dataStart = offset + 8
        dataLen = Math.min(size, buf.byteLength - dataStart)
        break
      }
      offset += 8 + size + (size & 1)
    }
    if (dataStart < 0 || dataLen < 4) return null
    const stepSamples = Math.max(160, Math.round(rate * 0.02))
    const totalSamples = Math.floor(dataLen / 2)
    const buckets = Math.max(1, Math.ceil(totalSamples / stepSamples))
    const values = new Float32Array(buckets)
    for (let b = 0; b < buckets; b++) {
      const start = b * stepSamples
      const end = Math.min(totalSamples, start + stepSamples)
      let sum = 0
      for (let i = start; i < end; i++) {
        const s = view.getInt16(dataStart + i * 2, true) / 32768
        sum += s * s
      }
      const rms = Math.sqrt(sum / Math.max(1, end - start))
      values[b] = Math.min(1, Math.pow(rms * 4.2, 0.8))
    }
    return {values, stepSec: stepSamples / rate}
  } catch {
    return null
  }
}

function localReply(words: string, rawText: string, status: VoiceStatus) {
  const {speaker, clap} = status
  const {name, command} = agents[speaker]
  const now = new Date()
  const clock = clockReply(words,now)
  if(clock)return clock
  const math = safeMathReply(rawText)
  if(math)return math
  const unsupported = unsupportedRealtimeReply(words)
  if(unsupported)return unsupported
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
  if (/^(hello|hi|good (?:morning|afternoon|evening)|who are you|what s your name|what is your name)$/.test(words) || words === 'hello ' + speaker || words === 'hi ' + speaker) {
    if (/^good (?:morning|afternoon|evening)$/.test(words)) return timeGreeting(speaker, now)
    return speaker === 'jarvis' ? 'I am Jarvis. Standing by for your command.' : 'I am Friday. How can I help?'
  }
  if (/^(help|what can you do)$/.test(words))
    return name + ' here. Try ' + command + ', open Calculator, open study material, or search Google for a topic. Say go to sleep to return to standby.'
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
  private speechEnd = 0
  private synthesis: AbortController | null = null
  private reasoning: AbortController | null = null
  private player: HTMLAudioElement | null = null
  private audioUrl: string | null = null
  private levelRaf = 0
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
              private ui: (action:DeskAction|'wake'|'sleep')=>void = ()=>{},
              private onVoiceLevel: (level: number) => void = () => {}) {}

  private tasks = new TaskFlow()
  private reviewVersion = 0
  private acks = new AcknowledgementPicker()
  private prefs: SpeechPreferences = {...defaultPreferences}
  private lastReply = ''
  private interruptedTimer = 0

  continuous = false
  studyInput:((words:string,raw:string)=>boolean)|null=null
  private listenUntil = 0
  private activeSpoken = ''
  private lastSpoken = ''
  private lastSpokenAt = -Infinity

  private followUp() {
    clearTimeout(this.timer)
    const duration=this.status.pendingApproval?60000:20000
    this.listenUntil=performance.now()+duration
    if(!this.continuous)this.timer=window.setTimeout(()=>this.sleep(),duration)
  }

  private cue(kind: 'wake' | 'listen' | 'command' | 'launch' | 'error' | 'interrupt' | 'haloEnter' | 'haloExit' | 'camOn' | 'camOff' = 'listen') {
    if (!this.status.sfxEnabled) return
    sfx.play(kind)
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
      const {text,ignored}=await res.json() as {text:string;ignored?:boolean}
      if(request.signal.aborted) return
      if(ignored || !text){
        if(ignored)this.gate.observeNoise(clip.pcm)
        return
      }
      // Prevent the assistant's own speaker output from triggering barge-in or desk actions.
      if(this.activeSpoken && isSelfEcho(text,this.activeSpoken)) return
      const command = address(text,true)?.command ?? text
      const action = deskAction(normalizeSpeech(command))
      if (action && ['guide','dismiss','apps','tasks','tools','normal','hide','mute'].includes(action)) {
        this.resetPending()
        this.listen()
        if(action==='normal'||action==='hide'||action==='mute')await this.respond(normalizeSpeech(command),command)
        else this.ui(action)
        return
      }
      if (/^(?:switch off|power off|shut down)$/.test(normalizeSpeech(command)) && address(text,true)) {
        this.listen()
        await this.respond(normalizeSpeech(command),command)
        return
      }
      if (stopCommand(text,this.status.speaker)) {
        this.resetPending()
        this.listen()
        this.markInterrupted()
        this.endedAt=clip.endedAt
        this.timing()
      }
    } catch {
      // Don't interrupt a working reply on a failed barge-in check.
    } finally {
      if (this.interrupt===request) this.interrupt=null
    }
  }

  private invalidateReview(){
    this.reviewVersion++
    const pending=this.status.pendingApproval
    if(pending){
      this.patch({pendingApproval:null})
      void requestVoice('decision',JSON.stringify({id:pending.id,text:'cancel'}),'application/json').catch(()=>{})
    }
  }

  private resetPending() {
    this.tasks.reset()
    this.invalidateReview()
  }

  private markInterrupted() {
    clearTimeout(this.interruptedTimer)
    this.cue('interrupt')
    this.patch({interrupted:true, pendingApproval:null})
    this.interruptedTimer = window.setTimeout(() => this.patch({interrupted:false}), 1200)
  }

  private patch(change: Partial<VoiceStatus>) {
    this.status = {...this.status, ...change}
    if (!this.stopped) this.changed(this.status)
  }

  async enable(silent=false) {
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
      if(!silent)this.cue()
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
    this.lastReply=''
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
    clearTimeout(this.interruptedTimer)
    clearTimeout(this.timer)
    this.gate.reset()
    this.resetPending()
    this.signal(0,false)
    this.patch({stage:'off', mic:false, heard:'', reply:'', error:'', inputDetected:false, wakeStatus:'', pendingApproval:null, interrupted:false})
    void requestVoice('session', JSON.stringify({action:'reset'}), 'application/json').catch(()=>{})
  }

  setClap(enabled: boolean) {
    this.clearClap()
    this.patch({clap:enabled, wakeStatus:""})
    for (const track of this.stream?.getAudioTracks() ?? []) {
      void track.applyConstraints?.({noiseSuppression:!enabled}).catch(()=>{})
    }
  }

  setSfx(enabled: boolean) {
    sfx.enabled = enabled
    this.patch({sfxEnabled: enabled})
  }

  setSpeaker(speaker: Speaker) {
    this.tasks.reset()
    if (speaker === this.status.speaker || this.setup) return
    this.sleep()
    this.patch({speaker})
    void requestVoice('session', JSON.stringify({action:'set_state', speaker}), 'application/json').catch(()=>{})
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
    this.followUp()
  }

  sleep(preserveTypedTask = false) {
    if (!preserveTypedTask) this.resetPending()
    this.stopRecognition()
    this.stopPlayback()
    this.activeSpoken = ''
    this.lastSpoken = ''
    this.lastSpokenAt = -Infinity
    clearTimeout(this.interruptedTimer)
    clearTimeout(this.timer)
    this.gate.reset()
    this.patch({stage:this.status.mic ? 'standby' : 'off', heard:'', reply:'', error:'', wakeStatus:'', interrupted:false})
  }

  private clearClap() {
    clearTimeout(this.clapTimer)
    this.nameEndedAt = this.lastClapAt = -Infinity
    this.clapSpeaker = null
  }

  private onClap(now: number) {
    if (!['standby','starting'].includes(this.status.stage)) return
    this.lastClapAt = now
    if (this.status.clap && this.clapSpeaker && isClapAfterName(now, this.nameEndedAt)) {
      this.ui('wake')
      this.patch({speaker:this.clapSpeaker})
      this.listen(true)
      this.cue('wake')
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
      const {text,ignored} = await response.json() as {text:string;ignored?:boolean}
      if (request.signal.aborted || this.recognition !== request) return
      this.recognition = null
      if (ignored) {
        this.gate.observeNoise(clip.pcm)
        this.patch({stage,wakeStatus:''})
        if(stage==='listening' && !this.continuous)
          this.timer=window.setTimeout(()=>this.sleep(), Math.max(0,this.listenUntil-performance.now()))
        return
      }
      if (stage === 'listening' && performance.now() - this.lastSpokenAt < 1000 && isSelfEcho(text, this.lastSpoken)) {
        this.patch({stage,wakeStatus:''})
        if(!this.continuous)
          this.timer=window.setTimeout(()=>this.sleep(), Math.max(0,this.listenUntil-performance.now()))
        return
      }
      const words = normalizeSpeech(text)
      this.endedAt=clip.endedAt
      this.speechEnd=clip.endedAt
      this.patch({audioLatency:undefined,latency:undefined})
      if (stage === 'standby' && this.status.stage === 'standby') {
        const name = assistantName(text)
        const clapBefore = name !== null && isClapBeforeName(this.lastClapAt, clip.endedAt)
        const wake = address(text) ?? (name && (!this.status.clap || clapBefore) ? {speaker:name,command:''} : null)
        const guide = deskAction(words)
        if (!wake && guide && ['guide','dismiss','apps','tasks','tools'].includes(guide)) {
          this.tasks.reset()
          this.listen(true)
          this.ui(guide)
          this.timing()
          return
        }
        if (wake) {
          this.tasks.reset()
          this.ui('wake')
          this.patch({speaker:wake.speaker})
          this.listen(true)
          if (!wake.command) {this.cue('wake');this.timing()}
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
          this.patch({wakeStatus:words ? 'Heard “'+text+'”. Say “Jarvis” before your request.' :
            'Sound detected, but the words were unclear. Try moving closer to the mic.'})
        }
      }
      if (stage === 'listening') {
        const name=assistantName(text)
        const named = address(text, true) ?? (name ? {speaker:name,command:''} : null)
        if (named) {
          if(!named.command)this.ui('wake')
          if (named.speaker!==this.status.speaker) this.resetPending()
          this.patch({speaker:named.speaker})
        }
        if (!words || named?.command === '') {
          this.listen(true)
          if(named)this.cue('wake')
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
    this.resetPending()
    this.patch({previewActions:enabled, pendingApproval:null})
  }

  async targets(): Promise<string[]> {
    return (await requestVoice('targets',null,'application/json')).json()
  }

  async runCommand(text:string) {
    if (this.setup || this.status.stage==='processing' || !text.trim()) return
    this.sleep(true)
    this.endedAt=this.speechEnd=0
    const command=address(text,true)?.command ?? text.trim()
    await this.respond(normalizeSpeech(command), command, true)
  }

  async confirmPending() {
    if(this.status.pendingApproval)await this.runCommand('Yes, confirm')
  }

  cancelPending() {
    this.resetPending()
    this.stopPlayback()
    if(this.status.mic)this.listen()
    this.patch({stage:this.status.mic?'listening':'off',reply:'Cancelled.'})
  }

  private async respond(words: string, text: string, typed=false) {
    this.pending = []
    if (stopCommand(words,this.status.speaker)) {
      this.resetPending()
      this.listen()
      this.markInterrupted()
      this.timing()
      return
    }
    if(!typed && this.studyInput?.(words,text)){
      this.listen(true)
      return
    }
    const pending=this.status.pendingApproval
    if(pending && /^(?:yes(?: (?:confirm|please|go ahead|do it|proceed))?|confirm(?: it)?|go ahead|proceed|do it|approved?)$/.test(words)){
      this.tasks.reset()
      const version=++this.reviewVersion
      this.patch({stage:'processing',pendingApproval:null})
      let message='The action was not available.'
      try {message=await window.jarvis.handoff({id:pending.id,text:words})}catch{}
      if(this.reviewVersion!==version)return
      this.patch({heard:text,reply:message,stage:this.status.mic?'listening':'off'})
      if(!typed)await this.speak(message)
      else if(this.status.mic)this.followUp()
      return
    }
    if(pending)this.invalidateReview()
    const prefCmd = conversationCommand(words)
    if (prefCmd) {
      this.tasks.reset()
      let msg = ''
      if (prefCmd.kind === 'speed') {
        this.prefs.speedScale = prefCmd.delta === 'normal' ? 1.0 : clampSpeed(this.prefs.speedScale + (prefCmd.delta === 'faster' ? 0.16 : -0.15))
        msg = prefCmd.delta === 'normal' ? 'Back to normal speed.' : prefCmd.delta === 'faster' ? 'Speaking faster.' : 'Speaking slower.'
      } else if (prefCmd.kind === 'verbosity') {
        this.prefs.verbosity = prefCmd.value
        msg = prefCmd.value === 'short' ? 'I will keep answers short.' : prefCmd.value === 'detailed' ? 'I will explain in more detail.' : 'Using balanced answer length.'
      } else if (prefCmd.kind === 'formal') {
        this.prefs.formalAddress = prefCmd.enabled
        msg = prefCmd.enabled ? 'Formal address enabled.' : 'Got it, I will keep it casual.'
      } else if (prefCmd.kind === 'switch') {
        this.setSpeaker(prefCmd.speaker)
        msg = prefCmd.speaker === 'friday' ? 'Switching to Friday.' : 'Switching to Jarvis.'
      } else if (prefCmd.kind === 'repeat') {
        msg = this.lastReply || 'There is nothing to repeat yet.'
      }
      this.patch({heard:text})
      if (typed) this.patch({reply:msg})
      else await this.speak(msg)
      return
    }
    if (/\b(?:shut down|power off|turn off|restart|reboot)(?: (?:the|my))? (?:windows|pc|computer|laptop|system|machine)\b/.test(words)) {
      this.tasks.reset()
      const message = 'I cannot shut down or restart Windows. Say Jarvis switch off to exit JARVIS.'
      this.patch({heard:text})
      if (typed) this.patch({reply:message})
      else await this.speak(message)
      return
    }
    if (/^(?:switch off|shut down|power off|exit|quit|close)(?: jarvis| friday)?$/.test(words)
        && /(?:jarvis|friday|switch off|power off|shut down)/.test(words)) {
      if(this.status.previewActions) {
        this.patch({stage:this.status.mic?'standby':'off',reply:'Preview only. Quit JARVIS.'})
      } else {
        this.mute()
        await window.jarvis.quit()
      }
      return
    }
    const action = deskAction(words)
    if (action) {
      this.resetPending()
      if(action==='hide' && !this.status.mic){
        this.patch({reply:'Enable the microphone or run Start Hands-Free.cmd before using background mode.'})
        return
      }
      if (this.status.previewActions && ['halo','camOn','hide'].includes(action)) {
        this.patch({stage:this.status.mic?'standby':'off', reply:'Preview only. '+text})
        return
      }
      if (action === 'halo' || action === 'camOn' || action === 'normal' || action === 'hide') {
        const workspaceMode = action === 'halo' || action === 'camOn' ? 'halo' : action === 'hide' ? 'standby' : 'normal'
        void requestVoice('session', JSON.stringify({action:'set_state', workspaceMode}), 'application/json').catch(()=>{})
      }
      this.ui(action)
      if(action==='halo')this.cue('haloEnter')
      else if(action==='normal')this.cue('haloExit')
      else if(action==='camOn')this.cue('camOn')
      else if(action==='camOff')this.cue('camOff')
      else if(action==='hide')this.cue('listen')
      if (action==='mute') this.mute()
      else if (action==='hide') this.sleep()
      else this.listen(true)
      this.timing()
      return
    }
    if (/^(go to sleep|sleep|standby|stand by)$/.test(words)) {
      this.tasks.reset()
      this.ui('sleep')
      this.sleep()
      this.patch({reply:'Back in standby.'})
      return
    }
    if (/^(?:clear (?:the )?(?:conversation|chat|context|memory)|forget that|start over|new topic)$/.test(words)){
      this.resetPending()
      this.lastReply=''
    }
    const turn=this.tasks.turn(text,this.status.previewActions)
    if(turn){
      let message=turn.message
      if(turn.review){
        const version=++this.reviewVersion
        try{
          const response=await requestVoice('review',JSON.stringify(turn.review),'application/json')
          const card=await response.json() as PendingApproval
          if(version!==this.reviewVersion)return
          this.patch({pendingApproval:card})
        }catch{
          if(version!==this.reviewVersion)return
          this.resetPending()
          message='Could not prepare the review. Start again.'
        }
      }else if(turn.task)message='Nothing is waiting for confirmation.'
      this.patch({heard:text,reply:message})
      if(typed && this.status.mic){
        this.patch({stage:'listening'})
        this.followUp()
      }
      this.timing()
      if(!typed)await this.speak(message,message.length>230?'Review the request on screen. Say confirm or cancel.':message)
      return
    }
    const reply = localReply(words, text, this.status)
    if (reply) {
      this.patch({heard:text})
      if (typed) this.patch({reply})
      else await this.speak(reply)
      return
    }
    clearTimeout(this.timer)
    const request = new AbortController()
    this.reasoning = request
    this.patch({heard:text,stage:'processing',error:'',reply:''})
    try {
      const response = await requestVoice('command',
        JSON.stringify({text,preview:this.status.previewActions}), 'application/json', request.signal)
      const action = await response.json() as {kind:string;message?:string;target?:string;verb?:string;action?:DeskAction;contextPrompt?:string;review?:PendingApproval}
      if (request.signal.aborted) return
      if(action.review)this.patch({pendingApproval:action.review})
      if (action.kind === 'desk' && action.action) {
        this.reasoning = null
        if (this.status.previewActions && ['halo','camOn','hide'].includes(action.action)) {
          this.timing()
          this.patch({stage:this.status.mic?'standby':'off', reply:'Preview only. '+text})
          return
        }
        this.ui(action.action)
        this.cue(action.action === 'halo' ? 'haloEnter' : action.action === 'normal' ? 'haloExit' : action.action === 'camOn' ? 'camOn' : action.action === 'camOff' ? 'camOff' : 'command')
        this.timing()
        if (typed) this.patch({stage:this.status.mic?'standby':'off', reply:action.message ?? ''})
        else if (action.message) await this.speak(action.message)
        else this.listen(true)
        return
      }
      if(action.kind==='launch' && action.target && action.verb==='open')this.tasks.opened(action.target)
      if (action.kind!=='question' || typed) {
        const message = action.kind==='picker' ? await window.jarvis.openStudyFile() :
          action.message ?? 'Try “Open Calculator” or “Search Google for Kirchhoff’s laws”.'
        if (request.signal.aborted) return
        this.reasoning = null
        this.timing()
        if (typed || action.kind==='picker') {
          if (action.kind === 'launch') this.cue('launch')
          this.patch({stage:this.status.mic?(this.continuous||action.review?'listening':'standby'):'off',reply:message})
          if(action.review && this.status.mic)this.followUp()
        } else {
          const success = action.kind==='launch' && /^(Opening |Closing |Minimizing |Maximizing |Restoring |Searching )| is in front\.$/.test(message)
          this.cue(success ? (action.verb === 'open' || action.verb === 'search' ? 'launch' : 'command') : action.kind === 'clarify' ? 'command' : 'error')
          const cached = /^(Opening|Closing) (WhatsApp|ChatGPT|Gmail|Google|Calculator)\.$|^Opening (Notepad|Chrome|YouTube|Claude)\.$|^Searching Google\.$/.test(message)
          let spokenAck = message
          if (success && !cached && action.target && action.verb) {
            spokenAck = this.acks.pick(this.status.speaker, action.verb, action.target)
          }
          await this.speak(message, spokenAck)
        }
        return
      }
      const stream=this.speechStream()
      const verbosityHint = this.prefs.verbosity === 'short'
        ? '\n\n(Respond concisely in one short sentence.)'
        : this.prefs.verbosity === 'detailed'
          ? '\n\n(Provide a clear, detailed explanation.)'
          : ''
      const localPrompt = (action.contextPrompt ?? text).slice(0,2200-verbosityHint.length) + verbosityHint
      const outcome = await routingApi<RouteResult>('run',localRequest(localPrompt, this.status.speaker),request.signal,
        reply=>{if (!request.signal.aborted && reply) {this.patch({reply});this.timing();stream(reply)}})
      if (request.signal.aborted) return
      this.reasoning = null
      if (!outcome.result) {
        this.stopPlayback()
        this.patch({stage:'standby',reply:'',error:outcome.reason})
        return
      }
      const {answer,steps}=outcome.result
      const fullReply=steps.length ? [answer,...steps].join(' ') : answer
      this.lastReply = fullReply
      this.patch({reply:fullReply})
      this.timing()
      void requestVoice('session', JSON.stringify({action:'record_qa', question:text, answer:fullReply, speaker:this.status.speaker}), 'application/json').catch(()=>{})
      stream(fullReply,true)
    } catch(error) {
      if (!request.signal.aborted) this.stopPlayback()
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
    this.speechEnd=0
    await this.speak(agents[this.status.speaker].preview)
  }

  async greet() {
    if (this.setup || this.stopped) return
    const speaker = this.status.speaker
    const now = new Date()
    const hour = now.getHours()
    const salutation = hour >= 5 && hour < 12 ? 'Good morning.'
      : hour >= 12 && hour < 17 ? 'Good afternoon.'
      : hour >= 17 && hour < 22 ? 'Good evening.'
      : 'Working late.'
    const online = speaker === 'jarvis' ? 'Jarvis online and listening.' : 'Friday online and listening.'
    this.speechEnd = 0
    this.cue('wake')
    if (this.status.output) {
      await this.speak(`${salutation} ${online}`)
    } else {
      this.patch({reply: `${salutation} ${online}`})
      if (this.status.mic) this.listen(true)
    }
  }

  private async speak(text: string, spoken = text) {
    this.lastReply = this.status.pendingApproval?'':text
    this.patch({reply:text, error:''})
    this.timing()
    const stream = this.speechStream()
    stream(spoken,true)
  }

  // Start speaking a stable phrase while the rest of the answer is generated.
  // Keep at most one rendered clip ahead and cancel the entire queue on stop.
  private speechStream() {
    clearTimeout(this.timer)
    this.stopPlayback()
    this.gate.reset()
    const request = new AbortController()
    this.synthesis = request
    const speaker = this.status.speaker
    let emitted = ''
    let finished = false
    let rendering = false
    let queued:{blob:Blob;env:WavEnvelope|null}|null=null
    const phrases:string[]=[]
    const finish=(error='')=>{
      if(request.signal.aborted)return
      if(this.activeSpoken){
        this.lastSpoken=this.activeSpoken
        this.lastSpokenAt=performance.now()
      }
      this.activeSpoken=''
      this.stopPlayback()
      this.gate.reset()
      if(error)this.cue('error')
      this.patch({stage:this.status.mic?'listening':'off',error})
      if(this.status.mic)this.followUp()
    }
    const pump=async()=>{
      if(request.signal.aborted)return
      if(!this.status.output){finish('Offline voices are missing. Run Setup.cmd.');return}
      if(!this.player && queued){
        const currentClip=queued
        queued=null
        this.audioUrl=URL.createObjectURL(currentClip.blob)
        const player=new Audio(this.audioUrl)
        this.player=player
        const tickLevel=()=>{
          if(this.player!==player || player.paused || player.ended){
            this.onVoiceLevel(0)
            return
          }
          let lvl=0
          if(currentClip.env){
            const idx=Math.floor(player.currentTime/currentClip.env.stepSec)
            lvl=currentClip.env.values[idx] ?? 0
          } else {
            // Smooth fallback pulse if WAV header couldn't be read.
            lvl=0.38+0.28*Math.sin(performance.now()*0.019)
          }
          this.onVoiceLevel(lvl)
          this.levelRaf=requestAnimationFrame(tickLevel)
        }
        player.onplaying=()=>{
          if(this.player!==player)return
          const audioLatency=this.speechEnd ? Math.round(performance.now()-this.speechEnd) : undefined
          this.speechEnd=0
          cancelAnimationFrame(this.levelRaf)
          this.levelRaf=requestAnimationFrame(tickLevel)
          this.patch({stage:'speaking',...(audioLatency ? {audioLatency} : {})})
        }
        player.onended=()=>{
          if(this.player!==player)return
          cancelAnimationFrame(this.levelRaf)
          this.onVoiceLevel(0)
          if(this.audioUrl)URL.revokeObjectURL(this.audioUrl)
          this.audioUrl=null
          this.player=null
          void pump()
        }
        player.onerror=()=>finish('Voice playback failed.')
        void player.play().catch(()=>finish('Voice playback failed.'))
      }
      if(rendering || queued)return
      const text=phrases.shift()
      if(!text){
        if(finished && !this.player)finish()
        return
      }
      rendering=true
      try{
        const spokenText=formatForSpeech(text)
        this.activeSpoken=(this.activeSpoken+' '+spokenText).trim()
        const response=await requestVoice('speak',JSON.stringify({voice:speaker,text:spokenText,speed:this.prefs.speedScale}),'application/json',request.signal)
        if(request.signal.aborted)return
        const blob=await response.blob()
        if(request.signal.aborted)return
        const env=await computeWavEnvelope(blob)
        if(request.signal.aborted)return
        queued={blob,env}
        rendering=false
        void pump()
      } catch(error){
        finish(error instanceof Error ? error.message : 'Speech output failed.')
      }
    }
    this.patch({stage:'processing'})
    return (text:string, final=false)=>{
      if(request.signal.aborted || finished)return
      // Only speak the model's answer. Desktop commands always come from the mic.
      const limited=text.length>240 ? text.slice(0,198).replace(/\s+\S*$/,'')+'. The full reply is on screen.' : text
      if(!limited.startsWith(emitted)){
        if(final){finished=true;void pump()}
        return
      }
      const remaining=limited.slice(emitted.length)
      if(final){
        if(remaining.trim())phrases.push(remaining.trim())
        finished=true
      } else if(!emitted && remaining.length<198){
        // Prefer natural sentence or clause boundaries before falling back to a balanced break.
        let part=remaining.match(/^.{12,84}?[.!?]\s/)?.[0] ??
          remaining.match(/^.{12,84}?[,;:]\s/)?.[0] ?? ''
        if(!part){
          const candidate=remaining.match(/^(?:\S+\s+){6,8}(?=\S)/)?.[0] ?? ''
          if(candidate){
            // Avoid stopping right after a dangling preposition, article, or conjunction.
            const trimmed=candidate.trimEnd().replace(/\s+(?:a|an|the|to|of|in|on|at|for|and|or|but|with|is|are|was|were|that)$/i,'')
            if(trimmed.split(/\s+/).length>=5) part=trimmed+' '
          }
        }
        if(!part || !remaining.startsWith(part))return
        emitted=part
        const chunk=part.trim()
        phrases.push(/[.!?,;:]$/.test(chunk)?chunk:chunk+',')
      }
      void pump()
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
    cancelAnimationFrame(this.levelRaf)
    this.levelRaf = 0
    this.onVoiceLevel(0)
    this.synthesis?.abort()
    this.synthesis = null
    if(this.activeSpoken){
      this.lastSpoken=this.activeSpoken
      this.lastSpokenAt=performance.now()
      this.activeSpoken=''
    }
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
