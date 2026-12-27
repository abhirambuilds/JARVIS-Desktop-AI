import {useEffect, useRef, useState} from 'react'
import {Activity, ArrowUpRight, AudioLines, AudioWaveform, CircleAlert, CircleDot, Eclipse,
  Focus, Gauge, Layers3, Maximize, Minimize, Orbit, Play, RotateCcw, ScanLine, Volume2, VolumeX} from 'lucide-react'
import {ParticleField, type CoreInput} from './particles'
import openingEffects from './assets/opening-effects.ogg'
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

export function Reveal({onLab,reduced,onReducedChange}:{onLab:()=>void;reduced:boolean;onReducedChange:(value:boolean)=>void}) {
  const [started,setStarted]=useState<number|null>(()=>reduced||sessionStorage.getItem('jarvis-opened') ? null : performance.now())
  const [elapsed,setElapsed]=useState(0)
  const [mode,setMode]=useState(0)
  const [timing,setTiming]=useState('')
  const [compact,setCompact]=useState(false)
  const [fullscreen,setFullscreen]=useState(false)
  const [showWorkspace,setShowWorkspace]=useState(true)
  const [openingAudible,setOpeningAudible]=useState(true)
  const [playing,setPlaying]=useState(false)
  const [soundError,setSoundError]=useState('')
  const current = modes[mode]
  const opening=started!==null
  const workspaceVisible=showWorkspace&&!compact&&(!opening||elapsed>=10650)
  const chapter=chapters.filter(item=>elapsed>=item.from).at(-1)!
  const sceneInput=useRef<CoreInput>({openingAt:started,level:0,mode:0})
  const shell=useRef<HTMLDivElement>(null)
  const priorFullscreen=useRef(false)
  const audio=useRef<AudioContext|null>(null)
  const openingSound=useRef<HTMLAudioElement>(null)
  const animation=useRef(0)
  const windowChanging=useRef(false)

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
      const duration=now-started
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
    selectMode(0)
    setSoundError('')
    setOpeningAudible(withAudio)
    setTiming('')
    setElapsed(0)
    const now=performance.now()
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

  return <div ref={shell} data-chapter={opening?chapter.id:'ready'} className={['reveal',current.name.toLowerCase(),
    reduced?'reduced':'',opening?'opening':'',compact?'compact':'',playing?'playing':''].join(' ')}>
    <audio ref={openingSound} src={openingEffects} preload="auto" hidden/>
    <div className="starfield" aria-hidden="true"/>
    <div className="flight-deck" aria-hidden="true"><div/><i/></div>
    <header className="reveal-top">
      <div className="reveal-brand"><Eclipse aria-hidden="true"/><strong>JARVIS</strong><span>Visual systems</span></div>
      <div className="reveal-controls" aria-label="Window and display controls">
        <button className="motion-control" onClick={toggleReduced} aria-pressed={reduced}><Activity/> <span>Reduced motion {reduced?'on':'off'}</span></button>
        <button className="full-control" onClick={toggleFullscreen}>{fullscreen?<Minimize/>:<Maximize/>}<span>{fullscreen?'Exit fullscreen':'Fullscreen'}</span></button>
        <button className="compact-toggle" onClick={toggleCompact}><Focus/><span>{compact?'Restore window':'Compact overlay'}</span></button>
        <button className="workspace-toggle" onClick={()=>setShowWorkspace(!showWorkspace)} aria-pressed={showWorkspace}><Layers3/><span>{showWorkspace?'Hide workspace':'Show workspace'}</span></button>
      </div>
    </header>

    <div className="reveal-stage">
      <div className="reveal-center" aria-hidden="true"><ParticleField input={sceneInput} reduced={reduced} mode={mode}/></div>
      <div className="stage-reticle" aria-hidden="true"/>
      {workspaceVisible && <div className={`workspace ${opening?'deploying':''}`} aria-label="Workspace" inert={opening}>
        <section className="workspace-panel workspace-left">
          <div className="panel-icon"><Gauge/></div>
          <h2>Performance lab</h2>
          <p>Compare rendering and local model performance.</p>
          <button onClick={onLab}>Open lab <ArrowUpRight/></button>
          <div className="workspace-foot"><div className="status-dot"/> On this device</div>
        </section>
        <section className="workspace-panel workspace-right">
          <div className="panel-icon"><AudioWaveform/></div>
          <h2>Audio response</h2>
          <div className="signal-bars" aria-hidden="true">{bars.map((height,i)=><i key={i} style={{height:`${height}%`}}/>)}</div>
          <button onClick={playSample}><span>{playing?'Replay sample':'Play sample'}</span><Play/></button>
          <div className="workspace-foot">{playing?'Playing test signal':'Ready for playback'}</div>
        </section>
      </div>}
      <div className="reveal-caption" aria-live={opening?'off':'polite'}>
        {opening ? <>
          <p>System startup</p>
          <h1>{chapter.title}</h1>
          <progress aria-label="Opening progress" max={openingMs} value={elapsed}/>
        </> : <>
          <p><current.Icon/> Core preview</p>
          <h1>{current.name}</h1>
          <span>{current.description}</span>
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
          <button key={name} onClick={()=>selectMode(index)} aria-pressed={mode===index}><Icon/><span>{name}</span></button>)}</div>
        <div className="reveal-actions">
          {(!workspaceVisible || compact) && <button className="play-sample" onClick={playSample}><Play/><span>Play sample</span></button>}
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
