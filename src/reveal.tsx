import {useEffect, useRef, useState} from 'react'
import './reveal.css'
import {ParticleField} from './particles'

type Mode = 'Standby'|'Listening'|'Thinking'|'Speaking'|'Error'
const modes: Mode[] = ['Standby','Listening','Thinking','Speaking','Error']

export function Reveal({onLab}:{onLab:()=>void}) {
  const [mode,setMode]=useState<Mode>('Standby')
  const [reduced,setReduced]=useState(()=>localStorage.getItem('jarvis-reduced')==='true')
  const [opening,setOpening]=useState(()=>localStorage.getItem('jarvis-reduced')!=='true')
  const [compact,setCompact]=useState(false)
  const [fullscreen,setFullscreen]=useState(false)
  const wasFullscreen=useRef(false)
  const [level,setLevel]=useState(0)
  const audio=useRef<AudioContext|null>(null)
  const frame=useRef(0)
  const [timing,setTiming]=useState<string>('')
  const [showWorkspace,setShowWorkspace]=useState(true)
  useEffect(()=>{
    if(!opening) return
    let previous=0
    let id=0
    const samples:number[]=[]
    const tick=(now:number)=>{
      if(previous) samples.push(now-previous)
      previous=now
      id=requestAnimationFrame(tick)
    }
    id=requestAnimationFrame(tick)
    const timer=window.setTimeout(()=>{
      if(samples.length) {
        const within=samples.filter(ms=>ms<=33).length
        setTiming(`Opening · ${within}/${samples.length} frames ≤ 33 ms (${(100*within/samples.length).toFixed(1)}%)`)
      }
      setOpening(false)
    },10000)
    return ()=>{clearTimeout(timer);cancelAnimationFrame(id)}
  },[opening])
  useEffect(()=>()=>{ cancelAnimationFrame(frame.current); void audio.current?.close() },[])
  const sample=async()=>{
    if(audio.current) await audio.current.close()
    const context=new AudioContext()
    audio.current=context
    const oscillator=context.createOscillator()
    const volume=context.createGain()
    const analyser=context.createAnalyser()
    oscillator.type='sine'
    oscillator.frequency.setValueAtTime(180,context.currentTime)
    oscillator.frequency.linearRampToValueAtTime(260,context.currentTime+1.1)
    volume.gain.setValueAtTime(0,context.currentTime)
    volume.gain.linearRampToValueAtTime(.09,context.currentTime+.15)
    volume.gain.linearRampToValueAtTime(.02,context.currentTime+1.1)
    volume.gain.linearRampToValueAtTime(0,context.currentTime+1.6)
    oscillator.connect(volume).connect(analyser).connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime+1.65)
    setMode('Speaking')
    const values=new Uint8Array(analyser.frequencyBinCount)
    const update=()=>{
      analyser.getByteTimeDomainData(values)
      let sum=0
      values.forEach(v=>{sum+=(v-128)**2})
      setLevel(Math.sqrt(sum/values.length)/128)
      frame.current=requestAnimationFrame(update)
    }
    cancelAnimationFrame(frame.current)
    update()
    oscillator.onended=()=>{
      if(audio.current!==context) return
      cancelAnimationFrame(frame.current)
      setLevel(0)
      audio.current=null
      if(context.state!=='closed') void context.close()
    }
  }
  const toggleReduced=()=>{
    const next=!reduced
    localStorage.setItem('jarvis-reduced',String(next))
    setReduced(next)
    if(next) setOpening(false)
  }
  const toggleCompact=async()=>{
    const next=!compact
    if(next) {
      wasFullscreen.current=fullscreen
      if(fullscreen) {await window.jarvis.setFullscreen(false);setFullscreen(false)}
    }
    await window.jarvis.setCompact(next)
    setCompact(next)
    if(!next && wasFullscreen.current) {await window.jarvis.setFullscreen(true);setFullscreen(true)}
  }
  return <div className={['reveal',mode.toLowerCase(),reduced?'reduced':'',opening?'opening':'',compact?'compact':''].join(' ')}
    style={{'--audio':level} as React.CSSProperties}>
    <div className="reveal-grid"/>
    <div className="reveal-top"><div><span className="reveal-mark">◈</span> J A R V I S <small> / INTERFACE 02</small></div>
      <div className="reveal-controls">
        <button onClick={toggleReduced} aria-pressed={reduced}>Reduced motion {reduced?'on':'off'}</button>
        <button onClick={async()=>{await window.jarvis.setFullscreen(!fullscreen);setFullscreen(!fullscreen)}}>{fullscreen?'Exit fullscreen':'Fullscreen'}</button>
        <button onClick={toggleCompact}>{compact?'Restore window':'Compact overlay'}</button>
        <button onClick={()=>setShowWorkspace(!showWorkspace)} aria-pressed={showWorkspace}>{showWorkspace?'Hide workspace':'Show workspace'}</button>
        <button onClick={onLab}>Performance lab</button>
      </div>
    </div>
    <div className="reveal-center">
      <ParticleField reduced={reduced}/>
      <div className="orbit-outer"/>
      <div className="orbit-mid"/>
      <div className="eclipse"><div className="eclipse-disc"/><div className="eclipse-flare"/></div>
      <div className="arc arc-one"/><div className="arc arc-two"/><div className="arc arc-three"/>
      <div className="crosshair">+</div>
    </div>
    <div className="reveal-caption" aria-live="polite"><span> INTERFACE PREVIEW / 0{modes.indexOf(mode)+1}</span><h1>{mode}</h1>
      <p>{opening?'Initializing visual systems':mode==='Standby'?'Calm idle animation':mode==='Listening'?'Listening animation preview':mode==='Thinking'?'Processing animation preview':mode==='Speaking'?'Audio response animation preview':'Error animation preview'}</p>
      {timing && <small className="reveal-timing">{timing}</small>}
    </div>
    {!opening && showWorkspace && <div className="workspace" aria-label="Workspace">
      <section className="workspace-panel workspace-left">
        <div className="workspace-kicker"><span>01 / SYSTEM</span><span className="workspace-indicator">●</span></div>
        <h2>Performance lab</h2>
        <p>Review your device benchmarks and compare graphics presets.</p>
        <button onClick={onLab}>Open lab <span>↗</span></button>
        <div className="workspace-foot">LOCAL BENCHMARK / PHASE 01</div>
      </section>
      <section className="workspace-panel workspace-right">
        <div className="workspace-kicker"><span>02 / INTERFACE</span><span className="workspace-indicator">●</span></div>
        <h2>Visual systems</h2>
        <p>Explore the interface states and listen to the reactive sample.</p>
        <button onClick={sample}>Play sample <span>▶</span></button>
        <div className="workspace-foot">CURRENT STATE / {mode.toUpperCase()}</div>
      </section>
    </div>}
    {opening?<button className="skip" onClick={()=>setOpening(false)}>Skip opening →</button>:
      <div className="reveal-bottom">
        <div className="mode-buttons" aria-label="Interface states">{modes.map(m=><button key={m} onClick={()=>setMode(m)} aria-pressed={mode===m}>{m}</button>)}</div>
        <button className="play-sample" onClick={sample}>▶ &nbsp; Play reactive sample</button>
      </div>}
  </div>
}
