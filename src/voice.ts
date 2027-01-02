import {convertUnits} from './conversions'
import {missionCommand,type Mission} from './mission'
import {isSpeakableStreamText, speechPrefix, splitSpeechSegments} from './speech-chunks'
import {address, agents, assistantName, isClapAfterName, isClapBeforeName, isSelfEcho, normalizeSpeech, stopCommand,
  VoiceGate, type Speaker, type Utterance} from './voice-gate'
import {clockReply} from './clock'
import {safeMathReply, unsupportedRealtimeReply} from './local-math'
import {evaluateWithUnits} from './engineering-math'
import {TelemetryRing, TurnTracer} from './telemetry'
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
import {detectMultilingualAddress, isMultilingualStop, localizedDesktopCommand, mixedRefusal} from './i18n/multilingual-commands'
import {classifyTrilingualApproval} from './i18n/trilingual-approval'
import {sfx} from './sfx'
import {VoicePlayout} from './voice-playout'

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

function localReply(words: string, rawText: string, status: VoiceStatus) {
  const {speaker, clap} = status
  const {name, command} = agents[speaker]
  const now = new Date()
  const clock = clockReply(words,now)
  if(clock)return clock
  const math = convertUnits(rawText) ?? safeMathReply(rawText)
  if(math)return math
  if(/[μµΩ]|(?:\d\s*(?:uF|mF|nF|pF|mA|uA|kOhm|ms|us|kV|mV|Hz|kg|Pa|N|J|W)\b)/i.test(rawText) && /[+\-*/^]/.test(rawText)){
    const expr=rawText.trim().replace(/^(?:(?:what(?:'s| is)|calculate|compute|evaluate|solve)\s+)/i,'').replace(/[?!.]+$/,'')
    const si=evaluateWithUnits(expr)
    if(si.ok&&si.formatted)return `${expr} equals ${si.formatted}.`
  }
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
  private queuedStop: Utterance | null = null
  private endedAt = 0
  readonly telemetry = new TelemetryRing(100)
  readonly tracer = new TurnTracer(120)
  private currentTurnId: string | null = null
  lastStopMs: number | null = null
  private speechEnd = 0
  private synthesis: AbortController | null = null
  private reasoning: AbortController | null = null
  private playout=new VoicePlayout()
  private timer = 0
  private nameEndedAt = -Infinity
  private lastClapAt = -Infinity
  private stopped = false
  private pending: Utterance[] = []
  private clapSpeaker: Speaker | null = null
  private clapTimer = 0
  private gate = new VoiceGate(clip => { void this.onSpeech(clip) }, at => this.onClap(at),
    async (pcm,interrupt,signal)=>{
      if(!this.status.mic||this.setup||this.status.pendingApproval||this.tasks.collectingDraft()||this.recognition||this.interrupt)return null
      const res=await requestVoice(interrupt?'recognize?hint=early-stop':'recognize?hint=early',
        pcm,'application/octet-stream',signal)
      return (await res.json()).text||null
    })

  private async decode(clip:Utterance,path:string,signal:AbortSignal,turnId:string|null=null){
    const start=performance.now()
    this.tracer.mark(turnId,'recognitionStart',start)
    const candidate=clip.candidate
    if(candidate && candidate.interrupt===(path==='recognize?hint=stop') && !this.status.pendingApproval && !this.tasks.collectingDraft()){
      // Bound the extra wait if the quick recognizer is cold or busy.
      let timer:ReturnType<typeof setTimeout>|undefined
      const early=await Promise.race([candidate.text,new Promise<null>(resolve=>{
        timer=setTimeout(()=>resolve(null),55)
      })]).finally(()=>clearTimeout(timer))
      if(early&&!signal.aborted&&!this.status.pendingApproval&&!this.tasks.collectingDraft()){
        const done=performance.now()
        this.telemetry.record('early-recognition',done-start)
        this.tracer.mark(turnId,'recognitionDone',done)
        this.tracer.setMeta(turnId,{decoder:'early'})
        return {text:early,ignored:false}
      }
    }
    const res=await requestVoice(path,clip.pcm,'application/octet-stream',signal)
    const result=await res.json() as {text:string;ignored?:boolean;decoder?:string}
    const done=performance.now()
    this.telemetry.record('full-recognition',done-start)
    this.tracer.mark(turnId,'recognitionDone',done)
    const vadRaw=Number(res.headers.get('x-jarvis-vad-ms'))
    const decRaw=Number(res.headers.get('x-jarvis-decode-ms'))
    const decName=res.headers.get('x-jarvis-decoder')||result.decoder||'server'
    this.tracer.setMeta(turnId,{
      decoder:decName,
      ...(Number.isFinite(vadRaw)&&vadRaw>=0?{vadMs:vadRaw}:{}),
      ...(Number.isFinite(decRaw)&&decRaw>=0?{decodeMs:decRaw}:{}),
    })
    return result
  }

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
  cancelStudy: (()=>void)|null=null
  studyNoteInput:((words:string,raw:string)=>boolean)|null=null
  onScreenAsk:((question:string,typed:boolean,share:boolean)=>Promise<boolean>)|null=null
  cameraToolsActive=false
  onMission:((action:Mission)=>Promise<string>)|null=null
  onStudioInput:((raw:string)=>boolean)|null=null
  routineControl:((words:string)=>boolean)|null=null
  gameInput:((words:string)=>boolean)|null=null
  gameChoice:'chess'|'c4'|'ttt'='chess'
  sharedGame=false
  onLocateElement:((target:string)=>Promise<string|null>)|null=null
  onClearHistory:(()=>void)|null=null
  onStep:((status:'running'|'done'|'guide'|'blocked'|'cancelled',title:string)=>void)|null=null
  private recentSteps:{status:string;title:string;at:string}[]=[]
  private logStep(status:'running'|'done'|'guide'|'blocked'|'cancelled',title:string){
    const entry={status,title:title.slice(0,90),at:new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'})}
    this.recentSteps=[entry,...this.recentSteps].slice(0,20)
    this.onStep?.(status,entry.title)
  }
  private listenUntil = 0
  private dictateUntil = 0
  private activeSpoken = ''
  private lastSpoken = ''
  private lastSpokenAt = -Infinity
  private onDeviceChange = () => {
    if (this.stopped || !navigator.mediaDevices?.enumerateDevices) return
    void navigator.mediaDevices.enumerateDevices().then(devices => {
      if (this.stopped) return
      const inputs = devices
        .filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default')
        .map((d, i) => ({id: d.deviceId, label: d.label || 'Microphone ' + (i + 1)}))
      const selectedStillExists = !this.status.selectedInput || inputs.some(i => i.id === this.status.selectedInput)
      this.patch({inputs, ...(!selectedStillExists ? {selectedInput: ''} : {})})
    }).catch(() => {})
  }
  private deviceListenerBound = false
  private reconnectAttempts = 0
  private reconnectTimer = 0
  private onVisibilityChange = () => {
    if (!document.hidden && !this.stopped && this.status.mic && this.capture?.state === 'suspended') {
      void this.capture.resume().catch(() => {})
    }
  }
  private visibilityBound = false

  private followUp() {
    clearTimeout(this.timer)
    const duration=this.status.pendingApproval?90000:180000
    this.listenUntil=performance.now()+duration
    if(!this.continuous)this.timer=window.setTimeout(()=>this.sleep(),duration)
  }

  endStudy() {
    this.stopPlayback()
    this.resetPending()
    if(this.status.stage!=='standby'){
      this.patch({stage:this.status.mic?'listening':'off'})
      if(this.status.mic)this.followUp()
    }
  }

  speakPublic(text: string) {
    if (this.stopped) return
    void this.speak(text)
  }

  createSpeechStream() {
    if (this.stopped) return () => {}
    return this.speechStream()
  }

  private cue(kind: 'wake' | 'listen' | 'command' | 'launch' | 'error' | 'interrupt' | 'haloEnter' | 'haloExit' | 'camOn' | 'camOff' = 'listen') {
    if (!this.status.sfxEnabled) return
    sfx.play(kind)
  }

  private timing() {
    if (this.currentTurnId) this.tracer.mark(this.currentTurnId,'firstUsefulText',performance.now())
    if (!this.endedAt) return
    const ms=Math.round(performance.now()-this.endedAt)
    this.telemetry.record('voice-text', ms, true)
    this.patch({latency:ms})
    this.endedAt=0
  }

  private async checkStop(clip:Utterance) {
    if (this.interrupt) {
      // Retain only the latest utterance while a barge-in check is in flight so a cough cannot eat "Jarvis stop".
      this.queuedStop = clip
      return
    }
    const request = new AbortController()
    this.interrupt=request
    try {
      const {text,ignored}=await this.decode(clip,'recognize?hint=stop',request.signal)
      if(request.signal.aborted) return
      if(ignored || !text){
        if(ignored)this.gate.observeNoise(clip.pcm)
        return
      }
      if (stopCommand(text,this.status.speaker)) {
        const stoppedAt=performance.now()
        this.resetPending()
        this.listen()
        this.lastStopMs=Math.max(0,Math.round(performance.now()-stoppedAt))
        this.telemetry.record('stop-to-silence',this.lastStopMs,true)
        this.markInterrupted()
        this.endedAt=clip.endedAt
        this.timing()
        return
      }
      // Prevent the assistant's own speaker output from triggering barge-in or desk actions.
      if(this.activeSpoken && isSelfEcho(text,this.activeSpoken)) return
      const command = address(text,true)?.command ?? text
      const words=normalizeSpeech(command)
      if(this.status.pendingApproval && (/^(discard|abort)$/.test(words) || classifyTrilingualApproval(command)==='cancel')){
        this.cancelPending()
        return
      }
      // Let a user explicitly redirect a long answer without replaying other
      // speech as input or treating an interrupted prompt as approval.
      if (!this.status.pendingApproval && /^(?:make it shorter|explain more simply|repeat that|close (?:the )?(?:screen )?note|go to sleep)$/.test(words)){
        this.cancelStudy?.()
        this.listen()
        await this.respond(words,command)
        return
      }
      if(!this.status.pendingApproval && /^(?:minimi[sz]e it|maximi[sz]e it|restore it|bring it back|write in notepad|type in notepad)$/.test(words)){
        this.listen()
        await this.respond(words,command)
        return
      }
      const action = deskAction(words)
      if (action && ['guide','dismiss','apps','tasks','tools','keyboard','normal','hide','mute'].includes(action)) {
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
    } catch {
      // Don't interrupt a working reply on a failed barge-in check.
    } finally {
      if (this.interrupt===request) {
        this.interrupt=null
        const nextStop = this.queuedStop
        this.queuedStop = null
        if (nextStop && !this.stopped && (this.status.stage==='speaking' || this.status.stage==='processing')) {
          void this.checkStop(nextStop)
        }
      }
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
    this.dictateUntil=0
    this.tasks.reset()
    this.invalidateReview()
  }

  private markInterrupted() {
    clearTimeout(this.interruptedTimer)
    if (this.currentTurnId) {
      this.tracer.finish(this.currentTurnId,'cancelled',performance.now())
      this.currentTurnId=null
    }
    this.cancelStudy?.()
    this.routineControl?.('stop')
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
      if (!this.deviceListenerBound && navigator.mediaDevices?.addEventListener) {
        navigator.mediaDevices.addEventListener('devicechange', this.onDeviceChange)
        this.deviceListenerBound = true
      }
      if (!this.visibilityBound && typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('visibilitychange', this.onVisibilityChange)
        this.visibilityBound = true
      }
      this.reconnectAttempts = 0
      clearTimeout(this.reconnectTimer)
      this.patch({mic:true, deviceName:stream.getAudioTracks()[0]?.label || 'Default microphone'})
      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          if (this.stopped) return
          const prevInput = this.status.selectedInput
          const nextAttempt = this.reconnectAttempts + 1
          this.mute(false)
          if (nextAttempt <= 3) {
            this.reconnectAttempts = nextAttempt
            this.patch({selectedInput: '', error: `Microphone disconnected. Reconnecting (${nextAttempt}/3)…`})
            const delay = [400, 1000, 2000][nextAttempt - 1]
            this.reconnectTimer = window.setTimeout(() => {
              if (!this.stopped && !this.status.mic) void this.enable(true)
            }, delay)
          } else {
            this.reconnectAttempts = 0
            this.patch({selectedInput: prevInput, error: 'The microphone disconnected. Reconnect it and click Enable mic.'})
          }
        }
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

  mute(manual = true) {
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
    if (this.deviceListenerBound && navigator.mediaDevices?.removeEventListener) {
      navigator.mediaDevices.removeEventListener('devicechange', this.onDeviceChange)
      this.deviceListenerBound = false
    }
    if (this.visibilityBound && typeof document !== 'undefined' && document.removeEventListener) {
      document.removeEventListener('visibilitychange', this.onVisibilityChange)
      this.visibilityBound = false
    }
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = 0
    if (manual) this.reconnectAttempts = 0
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
    if (!preserveTypedTask) {
      this.cancelStudy?.()
      this.resetPending()
    }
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
    if (!['standby','listening'].includes(this.status.stage)) return
    const clip = this.pending.shift()
    if (clip) void this.onSpeech(clip)
  }

  private async onSpeech(clip: Utterance) {
    if (!this.status.mic) return
    if (this.status.stage==='speaking' || (this.status.stage==='processing' && !this.recognition)) {
      await this.checkStop(clip)
      return
    }
    if (this.setup || this.recognition) {
      // Queue follow-up utterances that arrive while a wake or command recognition is still in flight
      // so back-to-back commands like "Close panels." -> "Study screen." are never dropped.
      this.pending.push(clip)
      if (this.pending.length > 2) this.pending.shift()
      return
    }
    const stage = this.status.stage
    if (stage !== 'standby' && stage !== 'listening') return
    const request = new AbortController()
    this.recognition = request
    const turnId = this.tracer.begin(this.status.speaker, clip.endedAt, clip.endpointAt)
    this.currentTurnId = turnId
    if (stage === 'standby') this.patch({wakeStatus:'Checking wake phrase…'})
    if (stage === 'listening') {
      clearTimeout(this.timer)
      this.patch({stage:'processing'})
    }
    try {
      const protectedTurn=this.status.pendingApproval||this.tasks.collectingDraft()
      const path = stage === 'standby' ? 'recognize?hint=name' : protectedTurn ? 'recognize?hint=draft'
        : this.cameraToolsActive ? 'recognize?hint=halo' : 'recognize'
      const {text,ignored} = await this.decode(clip,path,request.signal,turnId)
      if (request.signal.aborted || this.recognition !== request) {
        this.tracer.finish(turnId,'cancelled',performance.now())
        if(this.currentTurnId===turnId)this.currentTurnId=null
        return
      }
      this.recognition = null
      if (ignored) {
        this.tracer.finish(turnId,'ignored')
        if(this.currentTurnId===turnId)this.currentTurnId=null
        this.gate.observeNoise(clip.pcm)
        this.patch({stage,wakeStatus:''})
        if(stage==='listening' && !this.continuous)
          this.timer=window.setTimeout(()=>this.sleep(), Math.max(0,this.listenUntil-performance.now()))
        return
      }
      if (stage === 'listening' && performance.now() - this.lastSpokenAt < 1000 && isSelfEcho(text, this.lastSpoken)) {
        this.tracer.finish(turnId,'ignored')
        if(this.currentTurnId===turnId)this.currentTurnId=null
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
        if (!wake && guide && ['guide','dismiss','apps','tasks','tools','keyboard'].includes(guide)) {
          this.resetPending()
          this.listen(true)
          this.ui(guide)
          this.timing()
          return
        }
        if (wake) {
          this.resetPending()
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
        if ((!words && !/[\u0B80-\u0C7F]/u.test(text)) || named?.command === '') {
          this.listen(true)
          if(named)this.cue('wake')
          if (!words) this.patch({error:'No clear words detected. Try the command again.'})
          return
        }
        const command = named?.command ?? text
        await this.respond(normalizeSpeech(command), command)
      }
    } catch (error) {
      this.tracer.finish(turnId,'error')
      if(this.currentTurnId===turnId)this.currentTurnId=null
      if (!request.signal.aborted) {
        const keepListening = stage === 'listening' && this.status.mic
        this.patch({
          stage: keepListening ? 'listening' : (stage === 'listening' ? 'standby' : this.status.stage),
          wakeStatus:'',
          error:error instanceof Error ? error.message : 'Recognition failed.',
        })
        if (keepListening) this.followUp()
      }
    } finally {
      if (this.recognition === request) this.recognition = null
      if (!request.signal.aborted) this.drainPending()
    }
  }

  setPreviewActions(enabled:boolean) {
    this.resetPending()
    this.patch({previewActions:enabled, pendingApproval:null})
  }

  async inputActions(): Promise<string[]> {
    return (await (await requestVoice('input-actions',null,'application/json')).json()).actions
  }

  async targets(): Promise<string[]> {
    return (await requestVoice('targets',null,'application/json')).json()
  }

  async runCommand(text:string) {
    if (this.setup || !text.trim()) return
    if(this.status.stage==='processing' && !stopCommand(text,this.status.speaker))return
    this.sleep(true)
    this.endedAt=this.speechEnd=0
    const command=address(text,true)?.command ?? text.trim()
    await this.respond(normalizeSpeech(command), command, true)
  }

  async confirmPending() {
    if(this.status.pendingApproval)await this.runCommand('Yes, confirm')
  }

  leaveTask(){
    this.resetPending()
  }

  cancelPending() {
    this.resetPending()
    this.stopPlayback()
    if(this.status.mic)this.listen()
    this.patch({stage:this.status.mic?'listening':'off',reply:'Cancelled.'})
  }

  async requestDraftReview(service:'ChatGPT'|'Claude'|'Gmail'|'WhatsApp', content:string, recipient?:string, subject?:string, copies?:{cc?:string,bcc?:string}) {
    if (!content.trim() || content.length>800 || this.status.pendingApproval) return false
    if (this.status.previewActions) {
      this.speakPublic('Preview only. No text will be shared with '+service+'.')
      return true
    }
    const version = ++this.reviewVersion
    try {
      const payload = {service, content, ...(service==="Gmail"?copies:{}), ...(recipient ? {recipient} : {}), ...(subject ? {subject} : {})}
      const response = await requestVoice('review', JSON.stringify(payload), 'application/json')
      const card = await response.json() as PendingApproval
      if (version !== this.reviewVersion) return false
      if(!document.hasFocus())void window.jarvis.setVisible(true)
      this.patch({pendingApproval:card,reply:card.summary+' Say yes, confirm or cancel.'})
      if (this.status.mic) {
        this.followUp()
        void this.speak(this.status.reply,'Review the text on screen. Do you approve?')
      }
      return true
    } catch {
      return false
    }
  }

  private async rewriteLastReply(style: 'shorter' | 'simpler', text: string, typed: boolean) {
    const source = this.lastReply.trim()
    if (!source) {
      const msg = style === 'shorter' ? 'I will keep answers short.' : 'I will explain more simply.'
      this.patch({heard: text})
      if (typed) {
        this.patch({reply: msg, stage: this.status.mic ? 'listening' : 'off'})
        if (this.status.mic) this.followUp()
      } else await this.speak(msg)
      return
    }
    const instruction = style === 'shorter'
      ? `Rewrite this answer concisely in one short plain sentence (under 25 words):\n\n${source.slice(0, 1400)}`
      : `Explain this answer much more simply in plain everyday language using 1 or 2 short sentences:\n\n${source.slice(0, 1400)}`
    clearTimeout(this.timer)
    const request = new AbortController()
    this.reasoning = request
    this.patch({heard: text, stage: 'processing', error: '', reply: ''})
    const stream = typed ? null : this.speechStream()
    try {
      const outcome = await routingApi<RouteResult>(
        'run',
        localRequest(instruction, this.status.speaker),
        request.signal,
        reply => {
          if (!request.signal.aborted && reply) {
            this.patch({reply})
            this.timing()
            stream?.(reply)
          }
        },
      )
      if (request.signal.aborted) return
      this.reasoning = null
      if (!outcome.result) {
        this.stopPlayback()
        this.patch({stage: this.status.mic ? 'listening' : 'off', error: outcome.reason})
        if (this.status.mic) this.followUp()
        return
      }
      const {answer, steps} = outcome.result
      const fullReply = steps.length ? [answer, ...steps].join(' ') : answer
      this.lastReply = fullReply
      this.patch({reply: fullReply})
      this.timing()
      if (typed) {
        this.patch({stage: this.status.mic ? 'listening' : 'off'})
        if (this.status.mic) this.followUp()
      } else {
        stream?.(fullReply, true)
      }
    } catch (error) {
      if (this.currentTurnId) {
        this.tracer.finish(this.currentTurnId,'error')
        this.currentTurnId=null
      }
      if (!request.signal.aborted) {
        this.stopPlayback()
        this.patch({
          stage: this.status.mic ? 'listening' : 'off',
          error: error instanceof Error ? error.message : 'Could not rewrite the last answer.',
        })
        if (this.status.mic) this.followUp()
      }
    } finally {
      if (this.reasoning === request) this.reasoning = null
    }
  }

  private async respond(rawWords: string, rawText: string, typed=false) {
    // Strip leading discourse fillers ("now", "ok", "so", "well") and trailing vocatives (", friday", ", jarvis")
    // before matching approvals, desk commands, batch actions, or search intents.
    let text = rawText.trim()
      .replace(/^(?:(?:uh|um|now|ok|okay|alright|all right|so|then|next|well|and)[, ]+)+/i, '')
      .replace(/(?:[, ]+(?:jarvis|jervis|jarves|friday|fri day|fryday)(?:\s+ji)?)+[.!?]*$/i, '')
      .trim() || rawText.trim()
    const literalInput=this.tasks.collectingDraft() || this.dictateUntil>performance.now()
    if(!literalInput && !this.status.pendingApproval) {
      if(mixedRefusal(text)){
        this.patch({heard:text,reply:'No action taken.',stage:this.status.mic?'listening':'off'})
        if(this.status.mic)this.followUp()
        return
      }
      const localized=localizedDesktopCommand(text)
      if(localized){
        const addressed=detectMultilingualAddress(text)
        if(addressed && addressed.speaker!==this.status.speaker)this.patch({speaker:addressed.speaker})
        text=localized
      }
    }
    const words = normalizeSpeech(text) || rawWords
    if (stopCommand(rawWords,this.status.speaker) || stopCommand(words,this.status.speaker) || isMultilingualStop(rawText).isStop) {
      this.pending = []
      this.logStep('cancelled','Interrupted / stopped current response')
      this.resetPending()
      this.listen()
      this.markInterrupted()
      this.timing()
      return
    }
    if(this.dictateUntil>performance.now() && !this.status.pendingApproval){
      this.dictateUntil=0
      if(/^(?:no|cancel(?:led|ed)?|never mind|discard|abort)$/.test(words)){this.cancelPending();return}
      if(!/^(?:sleep|go to sleep|mute mic|background mode)$/.test(words)){
        const literal=rawText.trim()
        // The explicit prefix bypasses action parsing on the server.
        const command='write in Notepad: '+literal
        let message='That is too long. Dictate a shorter sentence.'
        if(command.length<=400){
          try{
            const res=await requestVoice('command',JSON.stringify({text:command,preview:this.status.previewActions}),'application/json')
            message=(await res.json()).message
          }catch{message='Unable to reach the editor.'}
        }
        this.patch({heard:literal,reply:message,stage:this.status.mic?'listening':'off'})
        if(!typed)await this.speak(message)
        else if(this.status.mic)this.followUp()
        return
      }
    }
    if(!this.status.pendingApproval&&this.routineControl?.(words)){
      if(this.status.mic)this.listen(true)
      return
    }
    if(!this.status.pendingApproval && this.gameInput?.(words)){
      this.patch({heard:text})
      if(this.status.mic&&this.status.stage!=='speaking')this.listen(true)
      return
    }
    if(!typed && !this.status.pendingApproval && this.studyInput?.(words,text)){
      if (this.status.stage !== 'speaking' && this.status.stage !== 'processing') this.listen(true)
      return
    }
    if(!this.status.pendingApproval && this.studyNoteInput?.(words,text)){
      if (this.status.stage !== 'speaking' && this.status.stage !== 'processing' && this.status.mic) this.followUp()
      return
    }
    const pending=this.status.pendingApproval
    // Decide against the original script. normalizeSpeech can remove quotes
    // or an entire non-English correction from a mixed-language response.
    const triDecision = classifyTrilingualApproval(text)
    const confirmMatch = triDecision === 'confirm'
    const cancelMatch = /^(?:cancel(?: it)?|never ?mind|discard|no|stop|don ?t do it|do not do it|abort|forget it)$/.test(words) || triDecision === 'cancel'
    const readBackMatch = /^(?:please )?(?:read (?:it|that|the draft|the message|the prompt)(?: back)?|read back|repeat that|say that again)$/.test(words)
    if(pending && readBackMatch){
      const summary=[pending.target, ...Object.values(pending.parameters), pending.summary].join('. ')
      this.patch({heard:text,reply:summary})
      if(typed){
        if(this.status.mic){this.patch({stage:'listening'});this.followUp()}
      }else{
        this.speechStream(true)(summary,true)
      }
      return
    }
    if(!pending && /^(?:please )?(?:read (?:it|the draft|the message|the prompt)(?: back)?|read back)$/.test(words)){
      const msg='Nothing is waiting to read back.'
      this.patch({heard:text})
      if(typed)this.patch({reply:msg})
      else await this.speak(msg)
      return
    }
    if(pending && confirmMatch){
      this.tasks.reset()
      const version=++this.reviewVersion
      this.patch({stage:'processing',pendingApproval:null})
      let message='The action was not available.'
      try {message=await window.jarvis.handoff({id:pending.id,text:'yes confirm'})}catch{}
      if(this.reviewVersion!==version)return
      this.patch({heard:text,reply:message,stage:this.status.mic?'listening':'off'})
      if(!typed)await this.speak(message)
      else if(this.status.mic)this.followUp()
      return
    }
    if(pending && cancelMatch){
      this.cancelPending()
      return
    }
    if(pending){
      const isCorrection = /^(?:(?:sorry|no|actually)[, ]+)?(?:change|update|replace) (?:the )?(?:recipient|subject|message|body|prompt|target)\b/i.test(text)
      const isContextSwitch = /^(?:why|what|how|when|where|who|explain|solve|open|close|switch|launch|search|show|hide|minimize|maximize|restore|activate|deactivate|go to sleep|sleep|stand ?by|mute|background mode|study screen|full ?screen|take (?:a )?photo)\b/i.test(words)
      if (!isCorrection && !isContextSwitch) {
        // Keep the pending approval open on ambiguous/noisy recognition instead of silently cancelling!
        const promptMsg = 'I did not catch that confirmation. Say yes, confirm to proceed, or cancel to discard.'
        this.patch({heard:text, reply:promptMsg, stage:this.status.mic?'listening':'off'})
        if(!typed) await this.speak(promptMsg,'Please approve or cancel the request.')
        else if(this.status.mic) this.followUp()
        return
      }
      this.invalidateReview()
    }
    if(!pending&&/^(?:clear|erase) (?:action |step |recent )?history$/.test(words)){
      this.recentSteps=[];this.onClearHistory?.()
      this.patch({heard:text,reply:'Recent steps cleared.'})
      if(this.status.mic)this.listen(true)
      return
    }
    if (/^(?:what happened|last step|what did you do|step history|recent steps)$/.test(words)) {
      const recap = this.recentSteps.length
        ? this.recentSteps.slice(0, 3).map(s => `${s.status}: ${s.title}`).join('. ')
        : 'No recent actions yet.'
      this.patch({heard: text})
      if (typed) {
        this.patch({reply: recap, stage: this.status.mic ? 'listening' : 'off'})
        if (this.status.mic) this.followUp()
      } else await this.speak(recap)
      return
    }
    const locateMatch = /^(?:(?:highlight|circle|point to|annotate)\s+(.+?)|(?:show me )?where is\s+(.+?)\s+on (?:my |the )?screen)$/i.exec(text.replace(/[.!?]+$/, ''))
    if (locateMatch && this.onLocateElement && !this.status.pendingApproval) {
      const target = (locateMatch[1]||locateMatch[2]).trim()
      if (target && target.length <= 120) {
        this.logStep('guide','Locate on screen')
        this.patch({heard: text, stage: 'processing'})
        const hint=await this.onLocateElement(target)
        if(hint){
          this.patch({reply:hint,stage:this.status.mic?'listening':'off'})
          this.timing()
          if(!typed)await this.speak(hint)
          else if(this.status.mic)this.followUp()
        }
        return
      }
    }
    const addressMatch = detectMultilingualAddress(text)
    if (addressMatch && addressMatch.speaker !== this.status.speaker) {
      this.resetPending()
      this.patch({speaker: addressMatch.speaker})
    }
    const local=this.tasks.collectingDraft()?null:missionCommand(text)
    if(local&&this.onMission&&!this.status.pendingApproval){
      const msg=await this.onMission(local)
      this.logStep('done','Mission control updated')
      this.patch({heard:text,reply:msg,stage:this.status.mic?'listening':'off'})
      this.timing()
      if(!typed)await this.speak(msg)
      else if(this.status.mic)this.followUp()
      return
    }
    // Live rewrite for "Make it shorter" / "Explain more simply" / "Simplify that".
    if (/^(?:make it shorter|shorter|keep it shorter|be briefer|summarize that|tldr)$/.test(words)) {
      this.tasks.reset()
      this.prefs.verbosity = 'short'
      await this.rewriteLastReply('shorter', text, typed)
      return
    }
    if (/^(?:explain (?:it |that )?more simply|simplify (?:it|that)|in simpler (?:terms|words)|explain simpler|make it simpler|eli5)$/.test(words)) {
      this.tasks.reset()
      await this.rewriteLastReply('simpler', text, typed)
      return
    }
    if (/^(?:repeat|repeat that|repeat your answer|say again|say that again|come again|pardon)$/.test(words)) {
      const msg = this.lastReply || 'There is nothing to repeat yet.'
      this.patch({heard: text})
      if (typed) {
        this.patch({reply: msg, stage: this.status.mic ? 'listening' : 'off'})
        if (this.status.mic) this.followUp()
      } else await this.speak(msg)
      return
    }
    // Direct zero-friction screen Q&A opens the floating Live Screen Note using local qwen3-vl:2b.
    const shareScreen=/^(?:search|ask|look up) (?:this|that|it) (?:on|in|with) chat ?g ?p ?t$/.test(words)
    const screenQuestion=/^(?:what|why|where|when|how|can you|solve|read|explain|identify|describe|summarize|help|answer|debug|fix|translate|which)\b.*\b(?:on|in|from|at) (?:(?:my|this|the|current|active|foreground) )*(?:window|screen)\b/.test(words)
    if (this.onScreenAsk && (screenQuestion || shareScreen || words==='what am i looking at' || /^(?:(?:what(?:'s| is) on|read|explain|describe|analyze|summarise|summarize|check|look at|help(?: me)? with|answer(?: from| the question on)?|solve(?: the (?:problem|question) on)?)\s+(?:(?:my|the|this)\s+)?(?:current\s+)?(?:window|screen)|what does (?:my|this|the) screen say|answer from my screen|explain what(?:'s| is) on my screen|solve this on my screen)$/.test(words))) {
      this.resetPending()
      if(this.status.previewActions){
        this.patch({stage:this.status.mic?'listening':'off',reply:'Preview only. No window captured.'})
        if(this.status.mic)this.followUp()
        return
      }
      const handled = await this.onScreenAsk(text, typed, shareScreen)
      if (handled) return
    }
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
      if (typed) {
        this.patch({reply:msg, stage:this.status.mic?'listening':'off'})
        if(this.status.mic)this.followUp()
      }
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
    const action = deskAction(words,!typed&&this.cameraToolsActive)
    if (this.currentTurnId) this.tracer.mark(this.currentTurnId,'intent',performance.now())
    if (action) {
      if (this.currentTurnId) this.tracer.mark(this.currentTurnId,'dispatch',performance.now())
      this.logStep(this.status.previewActions ? 'guide' : 'done', `Desk: ${action}`)
      this.resetPending()
      if(action==='hide' && !this.status.mic){
        this.patch({reply:'Enable the microphone or run Start Hands-Free.cmd before using background mode.'})
        return
      }
      if (this.status.previewActions && ['halo','camOn','hide','takePhoto'].includes(action)) {
        this.patch({stage:this.status.mic?'standby':'off', reply:'Preview only. '+text})
        return
      }
      if (action === 'halo' || action === 'camOn' || action === 'normal' || action === 'hide') {
        const workspaceMode = action === 'halo' || action === 'camOn' ? 'halo' : action === 'hide' ? 'standby' : 'normal'
        void requestVoice('session', JSON.stringify({action:'set_state', workspaceMode}), 'application/json').catch(()=>{})
      }
      if(action==='openGames'){
        this.gameChoice=words.includes('tic tac')?'ttt':words.includes('four in')?'c4':'chess'
        this.sharedGame=words.includes('two player')
      }
      this.ui(action)
      if(action==='halo')this.cue('haloEnter')
      else if(action==='normal')this.cue('haloExit')
      else if(action==='camOn')this.cue('camOn')
      else if(action==='camOff')this.cue('camOff')
      else if(action==='hide')this.cue('listen')
      if (action==='mute') this.mute()
      else if (action==='hide') this.sleep()
      else if(!['guideMode','actMode'].includes(action))this.listen(true)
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
    if(/^(?:type|write|dictate)(?: this| something)? (?:in|into|on) notepad$/.test(words) ||
       (this.tasks.editorActive() && /^(?:write|type|dictate|write this|type this)$/.test(words))){
      this.resetPending()
      this.dictateUntil=performance.now()+45000
      const prompt='What should I type?'
      this.patch({heard:text,reply:prompt,stage:this.status.mic?'listening':'off'})
      if(!typed)await this.speak(prompt)
      else if(this.status.mic)this.followUp()
      return
    }
    const turn=this.tasks.turn(text,this.status.previewActions)
    if(turn){
      this.logStep(turn.review ? 'guide' : 'done', turn.review?'Review requested':'Draft step')
      let message=turn.message
      if(turn.review){
        const version=++this.reviewVersion
        try{
          const response=await requestVoice('review',JSON.stringify(turn.review),'application/json')
          const card=await response.json() as PendingApproval
          if(version!==this.reviewVersion)return
          if(!document.hasFocus())void window.jarvis.setVisible(true)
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
      if(!typed)await this.speak(message,turn.review?'Review the request on screen. Do you approve?':message)
      return
    }
    const reply = localReply(words, text, this.status)
    if (reply) {
      this.patch({heard:text})
      if (typed) {
        this.lastReply=reply
        this.patch({reply,stage:this.status.mic?'listening':'off'})
        if(this.status.mic)this.followUp()
      }
      else await this.speak(reply)
      return
    }
    if (!this.status.pendingApproval && this.onStudioInput?.(text)) {
      this.patch({heard:text,stage:this.status.mic?'listening':'off'})
      this.timing()
      if(this.status.mic)this.followUp()
      return
    }
    clearTimeout(this.timer)
    const request = new AbortController()
    this.reasoning = request
    this.patch({heard:text,stage:'processing',error:'',reply:''})
    try {
      if (this.currentTurnId) this.tracer.mark(this.currentTurnId,'dispatch',performance.now())
      const response = await requestVoice('command',
        JSON.stringify({text,preview:this.status.previewActions}), 'application/json', request.signal)
      const action = await response.json() as {kind:string;message?:string;target?:string;verb?:string;action?:DeskAction;contextPrompt?:string;review?:PendingApproval}
      if (request.signal.aborted) return
      if(action.review){
        if(!document.hasFocus())void window.jarvis.setVisible(true)
        this.patch({pendingApproval:action.review})
      }
      if (action.kind === 'desk' && action.action) {
        this.reasoning = null
        if (this.status.previewActions && ['halo','camOn','hide','takePhoto'].includes(action.action)) {
          this.timing()
          this.patch({stage:this.status.mic?'standby':'off', reply:'Preview only. '+text})
          return
        }
        if (action.action === 'halo' || action.action === 'camOn' || action.action === 'normal' || action.action === 'hide') {
          const workspaceMode = action.action === 'halo' || action.action === 'camOn' ? 'halo' : action.action === 'hide' ? 'standby' : 'normal'
          void requestVoice('session', JSON.stringify({action:'set_state', workspaceMode}), 'application/json').catch(()=>{})
        }
        this.resetPending()
        this.ui(action.action)
        this.cue(action.action === 'halo' ? 'haloEnter' : action.action === 'normal' ? 'haloExit' : action.action === 'camOn' ? 'camOn' : action.action === 'camOff' ? 'camOff' : 'command')
        this.timing()
        if (typed) this.patch({stage:this.status.mic?'standby':'off', reply:action.message ?? ''})
        else if (action.message) await this.speak(action.message)
        else this.listen(true)
        return
      }
      if((action.kind==='launch'||action.kind==='preview') && action.target && action.verb==='open')this.tasks.opened(action.target)
      if (action.kind!=='question' || (typed && this.status.previewActions)) {
        const message = action.kind==='picker' ? await window.jarvis.openStudyFile() :
          action.message ?? 'Try “Open Calculator” or “Search Google for Kirchhoff’s laws”.'
        if (request.signal.aborted) return
        this.reasoning = null
        this.timing()
        if (typed || action.kind==='picker') {
          if (action.kind === 'launch') this.cue('launch')
          this.patch({stage:this.status.mic?'listening':'off',reply:message})
          if(this.status.mic)this.followUp()
        } else {
          const success = action.kind==='launch' && /^(Opening |Closing |Minimizing |Maximizing |Restoring |Searching )| is in front\.$/.test(message)
          this.cue(success ? (action.verb === 'open' || action.verb === 'search' ? 'launch' : 'command') : action.kind === 'clarify' ? 'command' : 'error')
          const cached = /^(Opening|Closing|Minimizing|Restoring|Maximizing|Searching) (WhatsApp|ChatGPT|Gmail|Google|Calculator|Notepad|Chrome|YouTube|Claude|Google Calendar|VS Code|File Explorer|Settings|Spotify|Chess\.com)\.$/.test(message)
          let spokenAck = action.kind==='input' || (action.kind==='batch' && !action.review) ? 'Done.' : message
          if (success && !cached && action.target && action.verb) {
            spokenAck = this.acks.pick(this.status.speaker, action.verb, action.target)
          }
          await this.speak(message, spokenAck)
        }
        return
      }
      const stream=typed?null:this.speechStream()
      const verbosityHint = this.prefs.verbosity === 'short'
        ? '\n\n(Respond concisely in one short sentence.)'
        : this.prefs.verbosity === 'detailed'
          ? '\n\n(Provide a clear, detailed explanation.)'
          : ''
      const localPrompt = (action.contextPrompt ?? text).slice(0,2200-verbosityHint.length) + verbosityHint
      const outcome = await routingApi<RouteResult>('run',localRequest(localPrompt, this.status.speaker),request.signal,
        reply=>{if (!request.signal.aborted && reply) {this.patch({reply});this.timing();stream?.(reply)}})
      if (request.signal.aborted) return
      this.reasoning = null
      if (!outcome.result) {
        this.stopPlayback()
        this.patch({stage:this.status.mic?'listening':'off',reply:'',error:outcome.reason})
        if(this.status.mic)this.followUp()
        return
      }
      const {answer,steps}=outcome.result
      const fullReply=steps.length ? [answer,...steps].join(' ') : answer
      this.lastReply = fullReply
      this.patch({reply:fullReply})
      this.timing()
      void requestVoice('session', JSON.stringify({action:'record_qa', question:text, answer:fullReply, speaker:this.status.speaker}), 'application/json').catch(()=>{})
      if(stream)stream(fullReply,true)
      else {
        this.patch({stage:this.status.mic?'listening':'off'})
        if(this.status.mic)this.followUp()
      }
    } catch(error) {
      if (!request.signal.aborted) this.stopPlayback()
      if (!request.signal.aborted) this.patch({
        stage:this.status.mic?'listening':'off',reply:'',error:error instanceof Error ? error.message : 'Local request failed.',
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
    if (this.setup || this.stopped || !this.status.mic) return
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
    // Keep lastReply across short action confirmations so "Make it shorter" / "Explain more simply" / "Repeat that"
    // continue referring to the previous real answer unless this is a substantial reply.
    if (!this.status.pendingApproval && (text.length >= 42 || !this.lastReply)) {
      this.lastReply = text
    }
    this.patch({reply:text, error:''})
    this.timing()
    const stream = this.speechStream()
    stream(spoken,true)
  }

  // With enough synthesis throughput, schedule up to two phrases ahead of playback.
  private speechStream(readBack=false) {
    clearTimeout(this.timer)
    this.stopPlayback(false)
    this.gate.reset()
    const request = new AbortController()
    this.synthesis = request
    const turnId = this.currentTurnId
    const speaker = this.status.speaker
    let emitted = ''
    let finished = false
    let rendering = false
    let firstAudio=true
    const phrases:string[]=[]
    const pushLong=(segment:string)=>{
      let rem=formatForSpeech(segment.trim())
      if(!isSpeakableStreamText(rem))return
      // Announce that no action was taken before speaking any dynamic preview details.
      if(firstAudio&&!rendering&&!phrases.length&&rem.startsWith('Preview only. ')){
        phrases.push('Preview only.')
        rem=rem.slice('Preview only. '.length).trimStart()
      }
      if(firstAudio&&!rendering&&!phrases.length&&rem.length>64){
        const first=speechPrefix(rem,true)
        if(first&&first.trim().length>=15&&first.length<=64&&rem.length-first.length>=12){
          phrases.push(first.trim())
          rem=rem.slice(first.length).trimStart()
        }
      }
      for(const part of splitSpeechSegments(rem,118))phrases.push(part)
    }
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
      this.drainPending()
    }
    const pump=async()=>{
      if(request.signal.aborted || this.synthesis!==request)return
      if(!this.status.output){finish('Offline voices are missing. Run Setup.cmd.');return}
      if(rendering || this.playout.size>=3)return
      const text=phrases.shift()
      if(!text){
        if(finished && !this.playout.size)finish()
        return
      }
      rendering=true
      try{
        const spokenText=text
        this.tracer.mark(turnId,'firstSynthRequest',performance.now())
        const response=await requestVoice('speak',JSON.stringify({voice:speaker,text:spokenText,speed:this.prefs.speedScale}),'application/json',request.signal)
        if(request.signal.aborted)return
        const synthMs=Number(response.headers.get('x-jarvis-synth-ms'))
        const cacheHdr=response.headers.get('x-jarvis-cache')
        this.tracer.setMeta(turnId,{
          ...(Number.isFinite(synthMs)&&synthMs>=0?{synthMs}:{}),
          ...(cacheHdr==='hit'||cacheHdr==='miss'?{cached:cacheHdr==='hit'}:{}),
        })
        const blob=await response.blob()
        if(request.signal.aborted)return
        await this.playout.enqueue(blob,request.signal,()=>{
          this.activeSpoken=(this.activeSpoken+' '+spokenText).trim().slice(-500)
          if(!firstAudio)return
          firstAudio=false
          const audioLatency=this.speechEnd ? Math.round(performance.now()-this.speechEnd) : undefined
          if(audioLatency!=null)this.telemetry.record('voice-audio',audioLatency)
          this.speechEnd=0
          this.patch({stage:'speaking',...(audioLatency!=null ? {audioLatency} : {})})
        },level=>this.onVoiceLevel(level),()=>void pump(),ev=>{
          this.tracer.mark(turnId,'decodedAudio',ev.decodedAt)
          this.tracer.mark(turnId,'scheduledOutput',ev.scheduledAt)
          this.tracer.finish(turnId,'ok')
          if(this.currentTurnId===turnId)this.currentTurnId=null
        })
        if(request.signal.aborted)return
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
      if(readBack && final){
        pushLong(text)
        finished=true
        void pump()
        return
      }
      const limited=text.length>900 ? text.slice(0,860).replace(/\s+\S*$/,'')+'. The full reply is on screen.' : text
      if(!limited.startsWith(emitted)){
        if(final){finished=true;void pump()}
        return
      }
      let remaining=limited.slice(emitted.length)
      if(final){
        if(remaining.trim())pushLong(remaining.trim())
        finished=true
      } else {
        // Only emit stable prefixes while the local model is still generating.
        let guard=0
        while(guard++<6 && remaining.length>0){
          const part=speechPrefix(remaining, !emitted)
          if(!part || !remaining.startsWith(part))break
          emitted+=part
          remaining=remaining.slice(part.length)
          const chunk=part.trim()
          pushLong(chunk)
        }
      }
      void pump()
    }
  }

  private stopRecognition() {
    this.pending = []
    this.queuedStop = null
    this.clearClap()
    this.interrupt?.abort()
    this.interrupt=null
    this.reasoning?.abort()
    this.reasoning = null
    this.recognition?.abort()
    this.recognition = null
  }

  private stopPlayback(cancelTurn = true) {
    if (cancelTurn && this.currentTurnId) {
      this.tracer.finish(this.currentTurnId,'cancelled',performance.now())
      this.currentTurnId=null
    }
    this.playout.stop()
    this.onVoiceLevel(0)
    this.synthesis?.abort()
    this.synthesis = null
    if(this.activeSpoken){
      this.lastSpoken=this.activeSpoken
      this.lastSpokenAt=performance.now()
      this.activeSpoken=''
    }
  }

  dispose() {
    this.stopped = true
    this.mute()
    this.playout.dispose()
  }
}
