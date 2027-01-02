import {useMission} from './mission-control'
import {locateLine} from './study-target'
import {lazy, Suspense, useEffect, useRef, useState} from 'react'
import {CommandGuide} from './command-guide'
import {ApprovalCard} from './approval-card'
import {ScreenStudy,type Selection} from './screen-study'
import {LiveStudyNote} from './live-study-note'
import {FloatingCapsule,type StepEntry} from './capsule'
import {ScreenAnnotator,type ScreenAnnotation} from './screen-annotator'
import {EntityCompanion} from './entity-companion'
const StudyReader = lazy(() => import('./study-reader').then(m => ({default: m.StudyReader})))
const GameRoom = lazy(() => import('./game-room').then(m => ({default: m.GameRoom})))
const MessagingPanel = lazy(() => import('./messaging-panel').then(m => ({default: m.MessagingPanel})))
const RoutinePanel = lazy(() => import('./routine-panel').then(m => ({default: m.RoutinePanel})))
const StudiosHub = lazy(() => import('./studios/StudiosHub').then(m => ({default: m.StudiosHub})))
const LanguageModal = lazy(() => import('./i18n/LanguageBar').then(m => ({default: m.LanguageModal})))
import type {StudioId} from './studios/StudiosHub'
import {loadLanguagePrefs, resetLanguagePrefs, saveLanguagePrefs, type LanguagePreferences} from './i18n/contract'
import {t} from './i18n/catalogs'
import {parseLanguageSwitchCommand} from './i18n/ime'
import {HaloDesk} from './halo'
import type {EntityInput} from './entity-core'
import {workspaceActions,type DeskAction} from './desk-commands'
import {List, Video, Activity, ArrowUpRight, AudioLines, AudioWaveform, CircleAlert, CircleDot, Eclipse,
  Focus, Gauge, GitBranch, Layers3, Maximize, Mic, Minimize, Orbit, Play, RotateCcw, ScanLine, Volume2, VolumeX} from 'lucide-react'
import {ParticleField, type CoreInput} from './particles'
import openingEffects from './assets/opening-effects.ogg'
import {initialVoice, VoiceController} from './voice'
import {VoicePanel} from './voice-panel'
import {sfx} from './sfx'
import './reveal.css'

const openingMs = 11800
const modes = [
  {name:'Standby', description:'Core at rest', Icon:CircleDot},
  {name:'Listening', description:'Scanning for input', Icon:ScanLine},
  {name:'Thinking', description:'Accelerating orbital tracks', Icon:Orbit},
  {name:'Speaking', description:'Visualizing audio output', Icon:AudioLines},
  {name:'Error', description:'Interrupted signal', Icon:CircleAlert},
]
const chapters = [
  {from:0, title:'Acquire signal', id:'acquire'},
  {from:1050, title:'Align orbital tracks', id:'transit'},
  {from:3800, title:'Acquire Earth', id:'earth'},
  {from:5400, title:'Scan night side', id:'night'},
  {from:7650, title:'Separate orbital layers', id:'separate'},
  {from:10550, title:'Deploy workspace', id:'dock'},
]
const bars = [9,14,10,22,30,17,28,43,56,41,65,52,34,60,75,48,57,39,46,26,31,16,24,10,13,8,14,8,11,6]

export function Reveal({studySelection,onStudyHandled,initialLaunch,onArmed,onLab,onRouting,reduced,onReducedChange,voiceShortcut,onVoiceShortcutHandled}:{
  studySelection:Selection|null;onStudyHandled:()=>void;
  initialLaunch:string;onArmed:()=>void;onLab:()=>void;onRouting:()=>void;reduced:boolean;onReducedChange:(value:boolean)=>void;
  voiceShortcut:number;onVoiceShortcutHandled:()=>void;
}) {
  const [started,setStarted]=useState<number|null>(()=>initialLaunch||reduced||sessionStorage.getItem('jarvis-opened') ? null : performance.now())
  const [elapsed,setElapsed]=useState(0)
  const [mode,setMode]=useState(0)
  const [timing,setTiming]=useState('')
  const [compact,setCompact]=useState(false)
  const [fullscreen,setFullscreen]=useState(false)
  const [showWorkspace,setShowWorkspace]=useState(true)
  const [openingAudible,setOpeningAudible]=useState(true)
  const [playing,setPlaying]=useState(false)
  const [soundError,setSoundError]=useState('')
  const [voiceOpen,setVoiceOpen]=useState(false)
  const [voiceStatus,setVoiceStatus]=useState(initialVoice)
  const voice=useRef<VoiceController|null>(null)
  const [hidden,setHidden]=useState(initialLaunch==='arm')
  const [halo,setHalo]=useState(false)
  const [camOn,setCamOn]=useState(false)
  const [selection,setSelection]=useState<(Selection & {revision:number})|null>(null)
  const [liveNote,setLiveNote]=useState<{image:string;question:string;revision:number;share:boolean}|null>(null)
  const [capsule,setCapsule]=useState(false)
  const [companion,setCompanion]=useState(false)
  const [annotation,setAnnotation]=useState<ScreenAnnotation|null>(null)
  const [readerOpen,setReaderOpen]=useState(false)
  const [gamesOpen,setGamesOpen]=useState(false)
  const [messagingOpen,setMessagingOpen]=useState(false)
  const [messagingService,setMessagingService]=useState<'Gmail'|'WhatsApp'>('Gmail')
  const [routinesOpen,setRoutinesOpen]=useState(false)
  const [studiosOpen,setStudiosOpen]=useState(false)
  const [langOpen,setLangOpen]=useState(false)
  const [langPrefs,setLangPrefs]=useState<LanguagePreferences>(()=>loadLanguagePrefs(typeof localStorage==='undefined'?undefined:localStorage))
  const langPrefsRef=useRef(langPrefs)
  langPrefsRef.current=langPrefs
  const updateLangPrefs=(next:LanguagePreferences)=>{
    langPrefsRef.current=next
    setLangPrefs(next)
    saveLanguagePrefs(next,typeof localStorage==='undefined'?undefined:localStorage)
    document.documentElement.lang=next.uiLocale
  }
  useEffect(()=>{document.documentElement.lang=langPrefs.uiLocale},[langPrefs.uiLocale])
  const [studioTab,setStudioTab]=useState<StudioId>('lectures')
  const [studioVoice,setStudioVoice]=useState<{text:string;id:number}|null>(null)
  const studioSeq=useRef(0)
  const studiosOpenRef=useRef(false)
  studiosOpenRef.current=studiosOpen
  const studioTabRef=useRef<StudioId>('lectures')
  studioTabRef.current=studioTab
  const [steps,setSteps]=useState<StepEntry[]>([])
  const stepSeq=useRef(0)
  const selectionRevision=useRef(0)
  const noteRevision=useRef(0)
  const [guide,setGuide]=useState(false)
  const [section,setSection]=useState('guide')
  const [action,setAction]=useState<{key:DeskAction;seq:number}|null>(null)
  const mission=useMission(voiceStatus,voice,()=>{
    finishOpening()
    if(voice.current)voice.current.continuous=false
    setHidden(false);setCapsule(false);setGuide(false);setAnnotation(null)
    setHalo(false);setCamOn(false);setSelection(null)
    if(hidden||!document.hasFocus())void window.jarvis.setVisible(true)
  })
  useEffect(()=>{
    if(voice.current)voice.current.cameraToolsActive=halo&&camOn
  },[halo,camOn])
  const missionRef=useRef(mission)
  missionRef.current=mission
  const locateRevision=useRef(0)
  async function captureUserPhoto(){
    const v=voice.current
    let stream:MediaStream|undefined
    try{
      let videoEl=document.querySelector('.halo video') as HTMLVideoElement|null
      if(!videoEl || videoEl.readyState<2 || !videoEl.videoWidth){
        stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280},height:{ideal:720}},audio:false})
        videoEl=document.createElement('video')
        videoEl.muted=true
        videoEl.playsInline=true
        videoEl.srcObject=stream
        await videoEl.play()
        // Wait briefly for auto-exposure to settle before snapping.
        await new Promise(r=>setTimeout(r,350))
      }
      const w=videoEl.videoWidth||640
      const h=videoEl.videoHeight||480
      const canvas=document.createElement('canvas')
      canvas.width=w;canvas.height=h
      const ctx=canvas.getContext('2d')!
      ctx.translate(w,0);ctx.scale(-1,1)
      ctx.drawImage(videoEl,0,0,w,h)
      const dataUrl=canvas.toDataURL('image/png')
      const res=await window.jarvis.savePhoto(dataUrl)
      sfx.play('pinch')
      v?.speakPublic(res.fileName?`Photo saved to Pictures, JARVIS, as ${res.fileName}.`:'Photo saved.')
    }catch{
      v?.speakPublic('I could not take a photo. Check camera permissions and try again.')
    }finally{
      stream?.getTracks().forEach(t=>t.stop())
    }
  }
  const ui=useRef<(key:DeskAction|'wake'|'sleep')=>void>(()=>{})
  ui.current=key=>{
    const v=voice.current
    if(!v)return
    if(['hide','normal','halo','camOn','capsule','sleep','guide','screen','mute','clearHighlights'].includes(key)){
      mission.close()
      locateRevision.current++
      setAnnotation(null)
      if(key!=='capsule')setCapsule(false)
    }
    if(key==='hide'||key==='normal'||key==='halo'||key==='mute')setLiveNote(null)
    if(key==='fullscreen'||key==='exitFullscreen'){
      const on=key==='fullscreen'
      if(!windowChanging.current){
        windowChanging.current=true
        void window.jarvis.setFullscreen(on).then(()=>setFullscreen(on)).finally(()=>{windowChanging.current=false})
      }
      return
    }
    if(key==='takePhoto'){
      void captureUserPhoto()
      return
    }
    if(key==='capsule'){v.continuous=false;setLiveNote(null);setCapsule(true);setGuide(false);setHalo(false);setCamOn(false);return}
    if(key==='exitCapsule'){setCapsule(false);return}
    if(key==='guideMode'){v.setPreviewActions(true);v.speakPublic('Guide mode enabled. I will highlight and preview without clicking or typing.');return}
    if(key==='actMode'){v.setPreviewActions(false);v.speakPublic('Act mode enabled. Approved actions will run.');return}
    if(key==='showCompanion'){setCompanion(true);return}
    if(key==='hideCompanion'){setCompanion(false);return}
    if(key==='clearHighlights'){setAnnotation(null);return}
    if(key==='openNotes'){setReaderOpen(true);setGuide(false);return}
    if(key==='openGames'){setCapsule(false);setGamesOpen(true);setGuide(false);return}
    if(key==='openMessaging'){setMessagingOpen(true);setGuide(false);return}
    if(key==='openRoutines'){setRoutinesOpen(true);setGuide(false);return}
    if(key==='openStudios'){setStudiosOpen(true);setGuide(false);return}
    if(key==='openLectures'){setStudioTab('lectures');setStudiosOpen(true);setGuide(false);return}
    if(key==='openResearch'){setStudioTab('research');setStudiosOpen(true);setGuide(false);return}
    if(key==='openEngLab'){setStudioTab('englab');setStudiosOpen(true);setGuide(false);return}
    if(key==='openLogic'){setStudioTab('logic');setStudiosOpen(true);setGuide(false);return}
    if(key==='openTools'){setStudioTab('tools');setStudiosOpen(true);setGuide(false);return}
    if(key==='openSpatial'){setStudioTab('spatial');setStudiosOpen(true);setGuide(false);return}
    if(key==='openDevices'){setStudioTab('devices');setStudiosOpen(true);setGuide(false);return}
    if(key==='openSemester'){setStudioTab('semester');setStudiosOpen(true);setGuide(false);return}
    if(key==='openPortfolio'){setStudioTab('portfolio');setStudiosOpen(true);setGuide(false);return}
    if(key==='openProactive'){setStudioTab('proactive');setStudiosOpen(true);setGuide(false);return}
    if(key==='openShowcase'){setStudioTab('showcase');setStudiosOpen(true);setGuide(false);return}
    if(key==='closeStudios'){setStudiosOpen(false);return}
    if(key==='screen'){
      setLiveNote(null)
      if(v.status.pendingApproval)return
      v.leaveTask()
      finishOpening()
      setGuide(false)
      setHidden(false)
      setSelection({revision:++selectionRevision.current})
      if(hidden)void window.jarvis.setVisible(true)
      return
    }
    if(key!=='wake')setSelection(null)
    if(key==='skip'){finishOpening();return}
    if(key==='wake'){
      if(!reduced && (hidden || (document.hidden && !halo))) beginOpening(true)
      void window.jarvis.setVisible(true)
      setHidden(false)
      setVoiceOpen(true)
      return
    }
    if(['guide','dismiss','apps','tasks','tools','keyboard'].includes(key)){
      finishOpening()
      setSection(key)
      if (key!=='dismiss'){
        setHidden(false)
        if (hidden || !document.hasFocus()) void window.jarvis.setVisible(true)
      }
      setGuide(key!=='dismiss')
      return
    }
    if((key.startsWith('gesture')||key.startsWith('ink')) && !camOn){
      v.speakPublic('Say Activate cam first, then ask for gesture tools.')
      return
    }
    if(key!=='sleep' && workspaceActions.has(key)){
      if(!halo)ui.current('halo')
      setGuide(false)
      setAction({key,seq:performance.now()})
      return
    }
    if(key==='preview'||key==='noPreview'||key==='retry'){
      if(halo && camOn){setGuide(false);setAction({key,seq:performance.now()})}
      else {setSection('tools');setGuide(true)}
      return
    }
    if(key==='camOn'){
      setGuide(false)
      setAction(null)
      finishOpening()
      stopTone()
      setPlaying(false)
      if(compact)void toggleCompact()
      setHalo(true)
      setCamOn(true)
      v.continuous=true
      setVoiceOpen(true)
      return
    }
    if(key==='camOff'){
      setCamOn(false)
      setAction(null)
      return
    }
    setGuide(false)
    setAction(null)
    finishOpening()
    stopTone()
    setPlaying(false)
    if(compact && key==='halo')void toggleCompact()
    setCamOn(false)
    setHalo(key==='halo')
    v.continuous=key==='halo'
    setVoiceOpen(true)
    if(key==='hide'){
      setHidden(true)
      void window.jarvis.setVisible(false)
    }
  }
  function deskClick(key:DeskAction){
    voice.current?.leaveTask()
    ui.current(key)
    if(key==='halo' && !voice.current?.status.mic)void voice.current?.enable().then(()=>{if(voice.current?.status.mic)voice.current?.listen()})
    else if(key==='halo'||key==='normal'||key==='camOn'||key==='camOff')voice.current?.listen()
  }
  const voiceMode = {off:0, starting:2, standby:0, listening:1, processing:2, speaking:3}[voiceStatus.stage]
  const current = modes[voiceOpen ? (voiceStatus.error && !voiceStatus.mic ? 4 : voiceMode) : mode]
  const opening=started!==null
  const workspaceVisible=showWorkspace&&!compact&&(!opening||elapsed>=10650)
  const chapter=chapters.filter(item=>elapsed>=item.from).at(-1)??chapters[0]
  const sceneInput=useRef<CoreInput>({openingAt:started,level:0,mode:0,voiceWaves:[]})
  const entityInput=useRef<EntityInput>({voiceLevel:0,micLevel:0,mode:0,tiltX:0,tiltY:0,pulses:[]})
  const reducedRef=useRef(reduced)
  reducedRef.current=reduced
  const shell=useRef<HTMLDivElement>(null)
  const priorFullscreen=useRef(false)
  const audio=useRef<AudioContext|null>(null)
  const openingSound=useRef<HTMLAudioElement>(null)
  const animation=useRef(0)
  const windowChanging=useRef(false)
  const lastChapterRef=useRef('')
  useEffect(()=>{
    const controller = new VoiceController(setVoiceStatus,(level,voiced)=>{
      shell.current?.style.setProperty('--mic-level', String(level))
      entityInput.current.micLevel = level
      const waves=sceneInput.current.voiceWaves
      const now=performance.now()
      if (voiced && now-(waves[0]?.at ?? -Infinity)>145) {
        waves.unshift({at:now, strength:Math.min(1,level*1.65)})
        if (waves.length>4) waves.pop()
      }
      if (voiced && now-(entityInput.current.pulses[0]?.at ?? -Infinity)>260) {
        entityInput.current.pulses.unshift({at:now, strength:Math.min(0.85,level*1.25)})
        if (entityInput.current.pulses.length>4) entityInput.current.pulses.pop()
      }
    },key=>ui.current(key),voiceLevel=>{
      shell.current?.style.setProperty('--voice-level', String(voiceLevel))
      sceneInput.current.level = voiceLevel
      entityInput.current.voiceLevel = voiceLevel
      const now=performance.now()
      if (voiceLevel>0.30 && now-(entityInput.current.pulses[0]?.at ?? -Infinity)>210) {
        entityInput.current.pulses.unshift({at:now, strength:Math.min(1,voiceLevel*1.25)})
        if (entityInput.current.pulses.length>4) entityInput.current.pulses.pop()
      }
    })
    voice.current = controller
    controller.onMission=action=>missionRef.current.run(action)
    controller.onStudioInput=raw=>{
      const sw=parseLanguageSwitchCommand(raw)
      if(sw){
        if(controller.status.pendingApproval)controller.cancelPending()
        const cur=langPrefsRef.current
        const next:LanguagePreferences=sw.surface==='ui'?{...cur,uiLocale:sw.locale}:sw.surface==='output'?{...cur,outputLocale:sw.locale}:{...cur,uiLocale:sw.locale,inputLocale:sw.locale,outputLocale:sw.locale}
        updateLangPrefs(next)
        controller.speakPublic(t(next.uiLocale,'lang.switched',{surface:sw.surface,language:sw.locale}))
        return true
      }
      if(!studiosOpenRef.current)return false
      const low=raw.toLowerCase()
      const tab=studioTabRef.current
      const hit=(tab==='lectures'&&/\b(?:explain|search lecture|mark (?:a )?doubt|pause (?:and|to) explain|chapters?|bilingual|smart speed|normal speed|audience questions?|speakers?|export (?:lecture|notebook))\b/.test(low))
        ||(tab==='research'&&/\b(?:ieee|apa|export (?:defense|evidence)|gaps?|disagreements?|inspect|check citations?)\b/.test(low))
        ||(tab==='englab'&&/\b(?:connect a |double (?:the )?capacitor|alias|bode|cutoff)\b/.test(low))
        ||(tab==='proactive'&&/\b(?:dashboard|widgets?|layout)\b/.test(low)&&/\b(?:next lab|build|exam|countdown|circuit|attendance|inbox)\b/.test(low))
      if(!hit)return false
      setStudioVoice({text:raw,id:++studioSeq.current})
      return true
    }
    controller.onClearHistory=()=>setSteps([])
    controller.onStep = (status, title) => {
      const at = new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'})
      setSteps(prev => [{id: ++stepSeq.current, at, status, title}, ...prev].slice(0, 20))
    }
    controller.onLocateElement = async target => {
      const revision=++locateRevision.current
      const current=()=>revision===locateRevision.current&&voice.current===controller&&controller.status.stage==='processing'
      try {
        const image = await window.jarvis.screenCapture({unfocused: true})
        if(!current())return null
        const frame=new Image()
        frame.src=image
        await frame.decode()
        const ocr=await window.jarvis.readCrop(image).catch(()=>null)
        if(!current())return null
        const width=frame.naturalWidth,height=frame.naturalHeight
        const line=locateLine(ocr?.lines??[],target.replace(/^the | (?:button|label)$/gi,''),width,height)
        if(line.pick||line.reason?.startsWith('Several')){
          const p=line.pick
          const hint=p?'Found the matching text.':'Multiple matches. Give me a more specific label.'
          missionRef.current.close()
          setCapsule(false);setGuide(false)
          setAnnotation({found:!!p,label:target,image,hint,x:(p?.x??0)/width,y:(p?.y??0)/height,w:(p?.w??0)/width,h:(p?.h??0)/height})
          return hint
        }
        const res = await fetch('/study/locate', {
          method: 'POST',
          headers: {Authorization: 'Bearer ' + location.hash.slice(1), 'Content-Type': 'application/json'},
          body: JSON.stringify({image, target}),
        })
        const data = await res.json()
        if (!res.ok) throw Error(data.detail || 'Could not annotate screen.')
        if(!current())return null
        missionRef.current.close();setCapsule(false);setGuide(false)
        setAnnotation({...data, image})
        return data.hint || (data.found ? `Highlighted ${data.label}.` : `Could not find ${target} on screen.`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Screen annotation failed.'
        return current()?msg:null
      }
    }
    controller.onScreenAsk = async (question, _typed, share) => {
      try {
        const image = await window.jarvis.screenCapture({unfocused: true})
        setSelection(null)
        setGuide(false)
        setHidden(false)
        missionRef.current.close();setCapsule(false);setAnnotation(null)
        setLiveNote({image, share, question:share?'Transcribe the main question or topic visible here for a tutor. Include only relevant facts.':question, revision: ++noteRevision.current})
        return true
      } catch {
        controller.speakPublic('Could not capture your screen right now. Try Study screen from the interface.')
        return true
      }
    }
    function arm(background:boolean, autoGreet=false){
      if(background || reducedRef.current)finishOpening()
      else beginOpening(true)
      stopTone()
      setPlaying(false)
      controller.sleep()
      setVoiceOpen(true)
      setGuide(false)
      setCamOn(false)
      setHalo(false)
      controller.continuous=false
      setHidden(background)
      if (background) void window.jarvis.setVisible(false)
      void controller.enable(background).then(()=>{
        if(background || !controller.status.mic)return
        if(autoGreet)void controller.greet()
        else controller.listen()
      })
    }
    const remove=window.jarvis.onDeskState(state=>{
      if(state==='arm'||state==='listen'||state==='autostart')arm(state==='arm',state==='autostart')
      if(state==='visible')setHidden(false)
      if(state==='reopen')ui.current('wake')
      if(state==='background'){
        if(controller.status.mic){ui.current('hide');controller.sleep()}
        else void window.jarvis.quit()
      }
      if(state==='mute'){controller.mute();ui.current('mute')}
    })
    if(initialLaunch){arm(initialLaunch==='arm');onArmed()}
    return ()=>{remove();controller.dispose();voice.current=null}
  },[])
  useEffect(()=>{
    if(hidden && voiceStatus.stage==='off' && voiceStatus.error){
      setHidden(false)
      void window.jarvis.setVisible(true)
    }
    if(halo && voiceStatus.stage==='off' && voiceStatus.error)ui.current('normal')
  },[hidden,halo,voiceStatus.error,voiceStatus.stage])
  useEffect(()=>{
    if(!halo)return
    function escape(e:KeyboardEvent){if(e.key==='Escape'&&!guide&&!document.querySelector('.p8-trainer,.p9-desk,.approval-card,.screen-study,.live-study-note'))deskClick('normal')}
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[halo,guide])
  useEffect(()=>{
    const nextMode = voiceOpen ? (voiceStatus.error && !voiceStatus.mic ? 4 : voiceMode) : mode
    sceneInput.current.mode = nextMode
    entityInput.current.mode = voiceStatus.interrupted ? 4 : nextMode
  },[mode,voiceOpen,voiceMode,voiceStatus.error,voiceStatus.mic,voiceStatus.interrupted])
  useEffect(()=>{
    if (!voiceStatus.mic) sceneInput.current.voiceWaves.length=0
  },[voiceStatus.mic])
  useEffect(()=>{
    if(!studySelection)return
    const controller=voice.current
    if(controller && !controller.status.pendingApproval){
      ui.current('screen')
      setSelection({...studySelection,revision:++selectionRevision.current})
      if(controller.status.mic)controller.listen()
    }
    onStudyHandled()
  },[studySelection])
  useEffect(()=>{
    if (!voiceShortcut) return
    finishOpening()
    stopTone()
    setPlaying(false)
    setVoiceOpen(true)
    voice.current?.listen()
    onVoiceShortcutHandled()
  },[voiceShortcut])

  function closeVoice() {
    voice.current?.mute()
    setVoiceOpen(false)
  }

  function toggleVoice() {
    if(voiceOpen) closeVoice()
    else {
      finishOpening()
      stopTone()
      setPlaying(false)
      setVoiceOpen(true)
    }
  }

  function stopTone() {
    cancelAnimationFrame(animation.current)
    const context=audio.current
    audio.current=null
    if(context && context.state!=='closed') void context.close().catch(()=>{})
    sceneInput.current.level=0
    shell.current?.style.setProperty('--signal','0')
  }

  useEffect(()=>()=>stopTone(),[])
  useEffect(()=>{
    if(!opening){lastChapterRef.current='';return}
    if(chapter.id!==lastChapterRef.current){
      lastChapterRef.current=chapter.id
      if(openingAudible && voiceStatus.sfxEnabled && !reduced){
        if(chapter.id==='earth'||chapter.id==='separate') sfx.play('boot')
        else if(chapter.id==='dock') sfx.play('deploy')
      }
    }
  },[opening,chapter.id,openingAudible,voiceStatus.sfxEnabled,reduced])
  useEffect(()=>{
    const sound=openingSound.current
    if(started===null || !openingAudible || !sound) return
    let active=true
    sound.currentTime=Math.max(0,(performance.now()-started)/1000)
    sound.volume=.83
    void sound.play().catch(error=>{
      if(active && error.name!=='AbortError') setSoundError('Startup sound could not play.')
    })
    return ()=>{
      active=false
      sound.pause()
    }
  },[started,openingAudible])
  useEffect(()=>{
    if(openingSound.current) openingSound.current.volume=voiceStatus.stage==='speaking'?.06:.83
  },[voiceStatus.stage,started])
  useEffect(()=>{
    if(started===null) return
    let animationId=0
    let previous=0
    let updated=0
    let frames=0
    let within=0
    let interrupted=false
    const checkVisibility=()=>{if(document.hidden) interrupted=true}
    document.addEventListener('visibilitychange',checkVisibility)
    const tick=(now:number)=>{
      const duration=Math.max(0,now-started)
      if(previous && now>previous) {
        frames++
        if(now-previous<=33) within++
      }
      previous=now
      if(now-updated>=85) {setElapsed(duration);updated=now}
      if(duration<openingMs) animationId=requestAnimationFrame(tick)
      else {
        if(frames&&!interrupted) setTiming(`${within.toLocaleString()}/${frames.toLocaleString()} frames ≤ 33 ms · ${(100*within/frames).toFixed(1)}%`)
        finishOpening()
      }
    }
    animationId=requestAnimationFrame(tick)
    return ()=>{
      cancelAnimationFrame(animationId)
      document.removeEventListener('visibilitychange',checkVisibility)
    }
  },[started])

  function selectMode(index:number) {
    stopTone()
    setPlaying(false)
    sceneInput.current.mode=index
    setMode(index)
  }

  function finishOpening() {
    openingSound.current?.pause()
    sceneInput.current.openingAt=null
    sessionStorage.setItem('jarvis-opened','true')
    setStarted(null)
  }

  function replay(withAudio:boolean) {
    if(reduced) return
    closeVoice()
    selectMode(0)
    beginOpening(withAudio)
  }

  function beginOpening(withAudio:boolean){
    setSoundError('')
    setOpeningAudible(withAudio)
    setTiming('')
    setElapsed(0)
    const now=Math.max(0,performance.now())
    sceneInput.current.openingAt=now
    setStarted(now)
  }

  function playSample() {
    selectMode(3)
    setSoundError('')
    const context=new AudioContext()
    audio.current=context
    const analyser=context.createAnalyser()
    const volume=context.createGain()
    const tone=context.createOscillator()
    const harmonic=context.createOscillator()
    const overtone=context.createGain()
    const now=context.currentTime
    tone.type='sine'
    harmonic.type='triangle'
    tone.frequency.setValueAtTime(142,now)
    tone.frequency.exponentialRampToValueAtTime(292,now+1.25)
    harmonic.frequency.setValueAtTime(284,now)
    harmonic.frequency.exponentialRampToValueAtTime(584,now+1.25)
    overtone.gain.value=.23
    volume.gain.setValueAtTime(0,now)
    volume.gain.linearRampToValueAtTime(.12,now+.17)
    volume.gain.linearRampToValueAtTime(.04,now+.52)
    volume.gain.linearRampToValueAtTime(.10,now+.84)
    volume.gain.exponentialRampToValueAtTime(.001,now+1.65)
    harmonic.connect(overtone).connect(volume)
    tone.connect(volume).connect(analyser).connect(context.destination)
    for(const node of [tone,harmonic]) {node.start(now);node.stop(now+1.7)}
    setPlaying(true)
    const values=new Float32Array(analyser.fftSize)
    const update=()=>{
      if(audio.current!==context) return
      analyser.getFloatTimeDomainData(values)
      const rms=Math.sqrt(values.reduce((sum,sample)=>sum+sample*sample,0)/values.length)
      const level=Math.min(1,rms*9)
      sceneInput.current.level=level
      shell.current?.style.setProperty('--signal',String(reduced?0:level))
      animation.current=requestAnimationFrame(update)
    }
    tone.onended=()=>{if(audio.current===context){stopTone();setPlaying(false)}}
    void context.resume().then(update).catch(()=>{
      if(audio.current===context){stopTone();setPlaying(false);setSoundError('The audio sample could not play.')}
    })
  }

  function toggleReduced() {
    const next=!reduced
    if(next && opening) finishOpening()
    if(next) {stopTone();setPlaying(false)}
    onReducedChange(next)
  }

  async function toggleFullscreen() {
    if(windowChanging.current) return
    windowChanging.current=true
    try {await window.jarvis.setFullscreen(!fullscreen);setFullscreen(!fullscreen)}
    finally {windowChanging.current=false}
  }

  async function toggleCompact() {
    if(windowChanging.current) return
    windowChanging.current=true
    try {
      if(!compact){
        priorFullscreen.current=fullscreen
        if(fullscreen){await window.jarvis.setFullscreen(false);setFullscreen(false)}
      }
      await window.jarvis.setCompact(!compact)
      setCompact(!compact)
      if(compact&&priorFullscreen.current){await window.jarvis.setFullscreen(true);setFullscreen(true)}
    } finally {windowChanging.current=false}
  }

  if(hidden)return <div data-standby={voiceStatus.stage}/>
  const reference=guide&&voice.current&&<CommandGuide key={section} section={section} voice={voice.current} close={()=>setGuide(false)}/>
  const study=selection&&voice.current&&<ScreenStudy key={selection.revision} initial={selection} close={()=>setSelection(null)} voice={voice.current}/>
  const liveStudyNote=liveNote&&voice.current&&<LiveStudyNote key={liveNote.revision} image={liveNote.image} initialQuestion={liveNote.question} share={liveNote.share} voice={voice.current} close={()=>setLiveNote(null)}/>
  const annotOverlay=annotation&&<ScreenAnnotator annotation={annotation} onClose={()=>setAnnotation(null)}/>
  const readerOverlay=readerOpen&&voice.current&&<Suspense fallback={null}><StudyReader voice={voice.current} close={()=>setReaderOpen(false)}/></Suspense>
  const gamesOverlay=gamesOpen&&voice.current&&<Suspense fallback={null}><GameRoom voice={voice.current} onSpeak={t=>voice.current?.speakPublic(t)} onClose={()=>setGamesOpen(false)}/></Suspense>
  const messagingOverlay=messagingOpen&&voice.current&&<Suspense fallback={null}><MessagingPanel initialService={messagingService} onPrepareReview={async (service,to,subject,body,copies)=>{
    if(!voice.current || voiceStatus.previewActions)return false
    return voice.current.requestDraftReview(service, body, to, service==='Gmail'?subject:undefined,copies)
  }} onClose={()=>setMessagingOpen(false)}/></Suspense>
  const routinesOverlay=routinesOpen&&voice.current&&<Suspense fallback={null}><RoutinePanel voice={voice.current} blocked={voiceStatus.previewActions||!!voiceStatus.pendingApproval}
    onCompose={service=>{setMessagingService(service);setMessagingOpen(true)}}
    onPrompt={async (service,text)=>await voice.current?.requestDraftReview(service,text)??false} onClose={()=>setRoutinesOpen(false)}/></Suspense>
  const studiosOverlay=studiosOpen&&<Suspense fallback={null}><StudiosHub initialTab={studioTab} voiceText={studioVoice}
    onTabChange={setStudioTab} onNotice={msg=>voice.current?.speakPublic(msg)} onClose={()=>setStudiosOpen(false)}/></Suspense>
  const langOverlay=langOpen&&<Suspense fallback={null}><LanguageModal prefs={langPrefs}
    onChange={updateLangPrefs}
    onReset={()=>updateLangPrefs(resetLanguagePrefs(typeof localStorage==='undefined'?undefined:localStorage))}
    onClose={()=>setLangOpen(false)}/></Suspense>
  const orbCompanion=companion&&<EntityCompanion status={voiceStatus} onClick={()=>{setCapsule(true);setCompanion(false)}}/>
  const approvalCard = voiceStatus.pendingApproval && (
    <ApprovalCard
      approval={voiceStatus.pendingApproval}
      onConfirm={() => { void voice.current?.confirmPending() }}
      onCancel={() => voice.current?.cancelPending()}
    />
  )
  if(capsule && voice.current)return <div ref={shell} className="capsule-mode">
    <FloatingCapsule voice={voice.current} status={voiceStatus} steps={steps} companion={companion}
      onToggleCompanion={()=>setCompanion(v=>!v)} onOpenNotes={()=>{setCapsule(false);setReaderOpen(true)}} onExit={()=>setCapsule(false)}/>
    {annotOverlay}
  </div>
  if(halo)return <div ref={shell} className={'reveal halo-mode '+voiceStatus.stage+(reduced?' reduced':'')}>
    <HaloDesk action={action} camActive={camOn} status={voiceStatus} entityInput={entityInput} reduced={reduced}
      dispatch={deskClick}
      launchApp={target=>{void voice.current?.runCommand('Open '+target)}}
      stopSpeech={()=>{if(voice.current?.status.pendingApproval)voice.current.cancelPending();else voice.current?.listen()}}
      speak={text=>voice.current?.speakPublic(text)}
      enable={()=>{void voice.current?.enable().then(()=>voice.current?.listen())}}/>
    {reference}
    {study}
    {liveStudyNote}
    {annotOverlay}
    {readerOverlay}
    {gamesOverlay}
    {messagingOverlay}
    {routinesOverlay}
    {studiosOverlay}
    {langOverlay}
    {orbCompanion}
    {approvalCard}
  </div>
  return <div ref={shell} data-chapter={opening?chapter.id:'ready'} className={['reveal',current.name.toLowerCase(),
    reduced?'reduced':'',opening?'opening':'',compact?'compact':'',playing?'playing':'',voiceOpen?'voice-open':''].join(' ')}>
    {reference}
    {study}
    {liveStudyNote}
    {annotOverlay}
    {readerOverlay}
    {gamesOverlay}
    {messagingOverlay}
    {routinesOverlay}
    {studiosOverlay}
    {langOverlay}
    {orbCompanion}
    {approvalCard}
    {mission.board}
    <audio ref={openingSound} src={openingEffects} preload="auto" hidden/>
    <div className="starfield" aria-hidden="true"/>
    <div className="flight-deck" aria-hidden="true"><div/><i/></div>
    <header className="reveal-top">
      <div className="reveal-brand"><Eclipse aria-hidden="true"/><strong>{t(langPrefs.uiLocale,'app.title')}</strong><span>{t(langPrefs.uiLocale,'app.mode.normal')}</span></div>
      <div className="reveal-controls" aria-label="Window and display controls">
        <button className="desk-toggle" title="Halo Mode · The Entity hands-free interface" onClick={()=>deskClick('halo')}><Video/>{t(langPrefs.uiLocale,'app.mode.halo')}</button>
        <button title="Mission Control" aria-label="Mission Control" onClick={mission.reveal}><Activity/><span>{mission.clockText||t(langPrefs.uiLocale,'app.controls.mission')}</span></button>
        <button className="capsule-toggle"  title="Floating Capsule · compact overlay with steps, privacy shield & files" onClick={()=>setCapsule(true)}><Layers3/>{t(langPrefs.uiLocale,'app.controls.capsule')}</button>
        <button className="reader-toggle" title="Phase 11 Reading Desk · local PDF & PowerPoint reader" onClick={()=>setReaderOpen(true)}><ScanLine/>{t(langPrefs.uiLocale,'app.controls.notes')}</button>
        <button className="routines-toggle" title="Phase 16 Routine Library · 22 routines across 10 apps" onClick={()=>setRoutinesOpen(true)}>{t(langPrefs.uiLocale,'app.controls.routines')}</button>
        <button className="messaging-toggle" title="Phase 14 Visible-window Gmail & WhatsApp draft composer" onClick={()=>setMessagingOpen(true)}>{t(langPrefs.uiLocale,'app.controls.draft')}</button>
        <button className="games-toggle" title="Phase 17 Offline Game Room · Tic-Tac-Toe, Four-in-a-Row & Chess" onClick={()=>setGamesOpen(true)}>{t(langPrefs.uiLocale,'app.controls.games')}</button>
        <button className="studios-toggle" title="JARVIS Studios · Lectures & new workspaces" onClick={()=>setStudiosOpen(true)}>{t(langPrefs.uiLocale,'app.controls.studios')}</button>
        <button className="lang-toggle" title="Languages · English, తెలుగు, தமிழ்" onClick={()=>setLangOpen(true)}>{langPrefs.uiLocale==='te-IN'?'తె':langPrefs.uiLocale==='ta-IN'?'த':'EN'}</button>
        <button className="guide-toggle" onClick={()=>deskClick('guide')}><List/>{t(langPrefs.uiLocale,'app.controls.commands')}</button>
        <button className="voice-toggle" onClick={toggleVoice} aria-pressed={voiceOpen}><Mic/><span>{voiceStatus.mic?t(langPrefs.uiLocale,'app.controls.voiceOn'):t(langPrefs.uiLocale,'app.controls.voice')}</span></button>
        <button title="Routing" onClick={()=>{finishOpening();onRouting()}}><GitBranch/><span>{t(langPrefs.uiLocale,'app.controls.routing')}</span></button>
        <button title="Reduced motion" className="motion-control" onClick={toggleReduced} aria-pressed={reduced}><Activity/> <span>Reduced motion {reduced?'on':'off'}</span></button>
        <button title="Fullscreen" className="full-control" onClick={toggleFullscreen}>{fullscreen?<Minimize/>:<Maximize/>}<span>{fullscreen?'Exit fullscreen':'Fullscreen'}</span></button>
        <button title="Compact overlay" className="compact-toggle" onClick={toggleCompact}><Focus/><span>{compact?'Restore window':'Compact overlay'}</span></button>
        <button title="Workspace" className="workspace-toggle" onClick={()=>setShowWorkspace(!showWorkspace)} aria-pressed={showWorkspace}><Layers3/><span>{showWorkspace?'Hide workspace':'Show workspace'}</span></button>
      </div>
    </header>

    <div className="reveal-stage">
      <div className="reveal-center" aria-hidden="true"><ParticleField input={sceneInput} reduced={reduced} mode={modes.indexOf(current)}/></div>
      <div className="stage-reticle" aria-hidden="true"/>
      {opening && !reduced && <div className="opening-hud" aria-hidden="true">
        <div className="opening-iris">
          <i style={{'--blade': 0} as React.CSSProperties}/>
          <i style={{'--blade': 1} as React.CSSProperties}/>
          <i style={{'--blade': 2} as React.CSSProperties}/>
          <i style={{'--blade': 3} as React.CSSProperties}/>
          <i style={{'--blade': 4} as React.CSSProperties}/>
          <i style={{'--blade': 5} as React.CSSProperties}/>
        </div>
        <div className="opening-compass"/>
        <div className="opening-orbits"><i/><b/><em/></div>
        <div className="opening-scan-beam"/>
        <div className="opening-shockwave"/>
        <div className="opening-rail left">
          <span>CORE // INITIALIZING</span>
          <span>SYNC · {(Math.min(100, elapsed/openingMs*100)).toFixed(0)}%</span>
          <span>ORBIT · 37.8° N</span>
          <span>VOICE · LOCAL ONNX</span>
        </div>
        <div className="opening-rail right">
          <span>OPTICS · CALIBRATED</span>
          <span>SECURITY · AIR-GAP</span>
          <span>LOCAL · LOOPBACK</span>
          <span>STATUS · {chapter.id.toUpperCase()}</span>
        </div>
        <div className="opening-matrix">
          <span className={elapsed >= 900 ? 'ok' : ''}>AUDIO WORKLET</span>
          <span className={elapsed >= 2600 ? 'ok' : ''}>PARAKEET + WHISPER</span>
          <span className={elapsed >= 4800 ? 'ok' : ''}>QWEN3 LOCAL</span>
          <span className={elapsed >= 7400 ? 'ok' : ''}>ENTITY CORE</span>
        </div>
        <div className="opening-ruler"/>
      </div>}
      {workspaceVisible && <div className={`workspace ${opening?'deploying':''}`} aria-label="Workspace" inert={opening}>
        <section className="workspace-panel workspace-left">
          <div className="panel-icon"><Gauge/></div>
          <h2>Performance lab</h2>
          <p>Compare rendering and local model performance.</p>
          <button onClick={onLab}>Open lab <ArrowUpRight/></button>
          <button onClick={()=>deskClick('screen')}>Study screen <ScanLine/></button>
          <div className="workspace-foot"><div className="status-dot"/> On this device</div>
        </section>
        {!voiceOpen && <section className="workspace-panel workspace-right">
          <div className="panel-icon"><AudioWaveform/></div>
          <h2>Audio response</h2>
          <div className="signal-bars" aria-hidden="true">{bars.map((height,i)=><i key={i} style={{height:`${height}%`}}/>)}</div>
          <button onClick={playSample}><span>{playing?'Replay sample':'Play sample'}</span><Play/></button>
          <div className="workspace-foot">{playing?'Playing test signal':'Ready for playback'}</div>
        </section>}
      </div>}
      {voiceOpen && (!opening || voiceStatus.reply || voiceStatus.error) && voice.current && <VoicePanel voice={voice.current} status={voiceStatus} close={closeVoice}/>}
      <div className="reveal-caption" aria-live={opening?'off':'polite'}>
        {opening ? <>
          <p>{voiceStatus.mic && voiceStatus.stage==='listening' ? voiceStatus.speaker.toUpperCase()+' · Listening' : 'System startup'}</p>
          <h1>{chapter.title}</h1>
          <progress aria-label="Opening progress" max={openingMs} value={elapsed}/>
        </> : <>
          <p><current.Icon/> {voiceOpen?'Voice assistant':'Core preview'}</p>
          <h1>{current.name}</h1>
          {!voiceOpen && <span>{current.description}</span>}
        </>}
      </div>
    </div>

    <footer className="reveal-bottom">
      {opening ? <>
        <div className="sequence" aria-label="Startup sequence">{chapters.map(item=><i key={item.from} className={elapsed>=item.from?'reached':''}/>)}</div>
        <div className="reveal-actions">
          <button onClick={()=>setOpeningAudible(!openingAudible)}>
            {openingAudible?<Volume2/>:<VolumeX/>}<span>{openingAudible?'Mute opening':'Unmute opening'}</span>
          </button>
          <button className="skip" onClick={finishOpening}>Skip opening <ArrowUpRight/></button>
        </div>
      </> : <>
        <div className="mode-buttons" aria-label="Interface states">{modes.map(({name,Icon},index)=>
          <button key={name} disabled={voiceOpen} onClick={()=>selectMode(index)} aria-pressed={!voiceOpen&&mode===index}><Icon/><span>{name}</span></button>)}</div>
        <div className="reveal-actions">
          {(!workspaceVisible || compact) && !voiceOpen && <button className="play-sample" onClick={playSample}><Play/><span>Play sample</span></button>}
          {(!workspaceVisible && !compact) && <button onClick={onLab}><Gauge/><span>Performance lab</span></button>}
          {!compact && <>
            <button disabled={reduced} onClick={()=>replay(false)}><RotateCcw/><span>Replay silently</span></button>
            <button disabled={reduced} onClick={()=>replay(true)}><Volume2/><span>Replay with sound</span></button>
          </>}
        </div>
      </>}
    </footer>
    {!opening && !compact && timing && <div className="reveal-timing">{timing}</div>}
    {soundError&&<div className="reveal-sound-error" role="status">{soundError}</div>}
  </div>
}
