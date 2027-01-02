import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Activity, ArrowDownToLine, BatteryCharging, Battery, Box, Check, CircleAlert, Cpu, Gauge,
  MemoryStick, Mic, Orbit, Play, Scan, Square, Video, AudioLines, Timer, ChevronDown} from 'lucide-react'
import '@fontsource/space-grotesk/latin-500.css'
import '@fontsource/space-grotesk/latin-600.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/noto-sans-telugu/telugu-400.css'
import '@fontsource/noto-sans-telugu/telugu-600.css'
import '@fontsource/noto-sans-tamil/tamil-400.css'
import '@fontsource/noto-sans-tamil/tamil-600.css'
import './style.css'
import {Bench, initial, clock, stages} from './bench'
import type {Preset} from './metrics'
import {Reveal} from './reveal'
import type {Selection} from './screen-study'
import {RoutingPanel} from './routing-panel'

declare global {
  interface Window {
    jarvis: {
      save:(data:string)=>Promise<boolean>
      gestureStore:import('./phase08/storage').StorageLike
      screenCapture:(opts?:{unfocused?:boolean})=>Promise<string>
      savePhoto:(dataUrl:string)=>Promise<{saved:boolean;fileName?:string;path:string}>
      readCrop:(data:string)=>Promise<import('./study-target').Reading>
      onStudy:(callback:(selection:Selection)=>void)=>()=>void
      standby:boolean
      quit:()=>Promise<void>
      deskReady:()=>void
      setVisible:(visible:boolean)=>Promise<void>
      onDeskState:(callback:(value:string)=>void)=>()=>void
      onMinimize:(cb:()=>void)=>void
      setGestureOverlay:(on:boolean)=>Promise<void>
      setCapsuleOverlay:(on:boolean,expanded?:boolean)=>Promise<void>
      getPrivacy:()=>Promise<{enabled:boolean;defaultKeywords:string[];customKeywords:string[]}>
      setPrivacy:(state:{enabled:boolean;customKeywords:string[]})=>Promise<{enabled:boolean;defaultKeywords:string[];customKeywords:string[]}>
      pickDocument:()=>Promise<{grantId:string;sourceId:string;name:string;format:string;pageCount:number;warnings:string[];conversionMessage:string}|null>
      pickOfficeFile:()=>Promise<string|null>
      saveDrawing:(data:string)=>Promise<string>
      setStudyOverlay:(on:boolean)=>Promise<void>
      setCompact:(value:boolean)=>Promise<void>
      setFullscreen:(value:boolean)=>Promise<void>
      getReducedMotion:()=>Promise<boolean|null>
      routineOpen:(id:string,input:string)=>Promise<string>
      handoff:(decision:{id:string;text:string})=>Promise<string>
      openStudyFile:()=>Promise<string>
      setReducedMotion:(value:boolean)=>Promise<void>
      onVoiceShortcut:(callback:()=>void)=>()=>void
    }
  }
}
function Mark(){
  return <svg width="37" height="37" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3.2">
    <path d="M4 22 15 4h12L10 32zM17 34 32 9l5 10-9 15z"/>
  </svg>
}
function App(){
  const [v,set]=useState(initial)
  const [exported,notify]=useState('')
  const canvas=useRef<HTMLCanvasElement>(null)
  const video=useRef<HTMLVideoElement>(null)
  const app=useRef<Bench>(null)
  useEffect(()=>{const bench=new Bench(canvas.current!,video.current!,set);app.current=bench;return ()=>bench.dispose()},[])
  const {machine:m,system,results,preset,busy,history}=v
  const stagesList=stages(v)
  const latest=history.at(-1)
  const trace=history.map((t,i)=>[(i+120-history.length)*5,Math.max(2,48-t*.92)].join(',')).join(' ')
  const seconds=stagesList.reduce((sum,item)=>sum+item.seconds,0)
  const remaining=busy?v.remaining+stagesList.slice(v.index+1).reduce((sum,item)=>sum+item.seconds,0):seconds
  const gpu=m?.gpu.match(/Intel\(R\) [^,]+?(?= \(| Direct3D|,)/)?.[0] || m?.gpu.split(',')[1] || 'WebGL 2'
  const listening=v.mic==='Listening'
  const canRun=v.online&&m?.speech&&!m.error&&!listening
  const exportResults=async()=>{
    try{
      const success=await window.jarvis.save(JSON.stringify({
        build:'0.1.0',exported:new Date().toISOString(),machine:m,microphone:v.mic,
        rendering:'1280x720 WebGL2',frameBudgetMs:33,targetPercent:95,
        speech:'faster-whisper tiny.en, CPU int8, fixed Windows speech sample',
        results},null,2))
      if(success) notify('Report saved')
    } catch {notify('Could not save report')}
    setTimeout(()=>notify(''),4000)
  }
  return <>
    <header><nav><Mark/><strong>JARVIS</strong><span className="divider"/>Performance Lab
      <span className="grow"/>
      <span className="flag">{system?.plugged?<BatteryCharging/>:<Battery/>}
        {system?.plugged==null?'Power unknown':system.plugged?'Plugged in':'On battery'}</span>
      <span className="divider"/>
      <span className="flag"><b className={v.online?'dot':'dot off'}/>{v.online?'Local service online':'Service offline'}</span>
    </nav></header>
    <main>
      <div className="heading">
        <div><div className="eyebrow"><i/> PHASE 01 <span>/</span> SYSTEM PERFORMANCE</div>
        <h1>Hardware benchmark</h1></div>
        <div className="hardware"><Cpu/>{m?.cpu.replaceAll('(R)','').replaceAll('(TM)','') || 'Detecting processor'}
          <span className="divider"/><Box/><span title={m?.gpu}>{gpu.replaceAll('(R)','').replaceAll('(TM)','')}</span>
          <span className="divider"/><MemoryStick/>{m?.ramGiB??'–'} GiB</div>
      </div>
      {v.err && <div role="alert"><CircleAlert/>{v.err}</div>}
      <div className="grid">
        <section className="scene">
          <div className="halo"/><div className="ruler"/><div className="ruler right"/>
          <canvas width="1280" height="720" ref={canvas}/>
          <div className="hud"><div><b className="dot"/> LIVE RENDER</div>
            <span><Scan/> 1280 × 720</span></div>
          <video className={v.camera?'shown':''} ref={video} playsInline muted/>
          <div className="readout"><div>{v.fps}<small>FPS</small></div>
            <svg viewBox="0 0 600 48" preserveAspectRatio="none">
              <path d="M0 17.64H600" stroke="#7d99b0" strokeDasharray="4 6" opacity=".5"/>
              <polyline points={trace} stroke="#4de7e9" fill="none" strokeWidth="1.7" vectorEffect="non-scaling-stroke"/>
            </svg>
            <div>{latest?.toFixed(1)??'–'}<small>ms</small></div>
          </div>
        </section>
        <section className="panel">
          <div className="row"><h2>Test sequence</h2><span className="time"><Timer/>{clock(remaining)}</span></div>
          <div className="steps">{stagesList.map((stage,i)=>
            <div key={i} className={'step '+(v.index===i?'current':'')}>
              <span className="num">{i<v.index||v.status==='Complete'?<Check/>:'0'+(i+1)}</span>
              <div><strong>{stage.name}</strong><p>{v.index===i?v.status:
                ['Graphics baseline','Camera, speech & Qwen on CPU','Same inputs on GPU'][i]}</p></div>
              <small>{clock(v.index===i?v.remaining:stage.seconds)}</small>
            </div>)}</div>
          <div className="row options"><span>Graphics</span><div className="segment">
            {(['High','Light'] as Preset[]).map(p=><button key={p} disabled={busy} aria-pressed={p===preset}
              onClick={()=>app.current?.patch({preset:p,status:'Ready'})}>{p}</button>)}
          </div></div>
          <div className="row options">
            <button className="link" disabled={busy||listening} id="mic" title="Speak for four seconds to check the input level"
              onClick={()=>app.current?.mic()}><Mic/>{v.mic}
              {listening&&<meter min="0" max="100" value={v.level}/>}</button>
            <label><select disabled={busy} aria-label="Duration" value={v.quick?'quick':'full'}
              onChange={e=>app.current?.patch({quick:e.target.value==='quick',status:'Ready'})}>
              <option value="full">Full test</option><option value="quick">Quick test</option></select><ChevronDown/></label>
          </div>
          <button className={busy?'action stop':'action'} id="start" disabled={busy?v.status==='Stopping':!canRun}
            onClick={()=>busy?app.current?.stop():app.current?.start()}>
            {busy?<Square fill="currentColor"/>:<Play fill="currentColor"/>}
            {busy?'Stop benchmark':'Start benchmark'}
          </button>
          <p className="note"><Video/> {v.camera?'Preview active · Video stays on device':'Camera turns on during combined load'}</p>
        </section>
      </div>
      <section className="metrics">
        {[
          [Cpu,'CPU usage',system?.cpu,'%'],[MemoryStick,'Memory used',system?.usedGiB,'GiB'],
          [AudioLines,'Speech delay',v.speech,'ms'],[Orbit,'Qwen3 4B',v.model?.tps,'tok/s'],
          [Activity,'First token',v.model?.firstMs,'ms']
        ].map(([Icon,label,value,unit]:any)=><div key={label}>
          <span><Icon/>{label}</span><strong>{value??'—'} <small>{unit}</small></strong>
        </div>)}
      </section>
      <div className="row comparison"><h2>Run comparison</h2>
        <span className="target"><Gauge/> Target ≥ 95% of frames within 33 ms</span>
        <button disabled={!results.length||busy} onClick={exportResults} id="save"><ArrowDownToLine/>{exported||'Export JSON'}</button>
      </div>
      {!results.length?<div className="empty">Complete a test to compare frame times and model speed here.</div>:
        <section className="results"><table><thead><tr>
          {['Load','Graphics','FPS','P95 ms','≤ 33 ms','CPU','Peak GiB','Speech ms','Tok/s','First ms','Result'].map(t=><th key={t}>{t}</th>)}
        </tr></thead><tbody>{results.map(r=><tr key={r.started}>
          <td>{r.engine}</td><td>{r.preset}</td><td>{r.fps}</td><td>{r.p95?.toFixed(1)}</td>
          <td title={r.within+' of '+r.total}>{r.pct}%</td><td>{r.cpu}%</td><td>{r.peakGiB}</td>
          <td>{r.speechMs??'–'}</td><td>{r.tps??'–'}</td><td>{r.firstMs??'–'}</td>
          <td className={r.status==='Below target'||r.status==='Incomplete'?'warn':''}>{r.status}</td>
        </tr>)}</tbody></table></section>}
      <footer>JARVIS 0.1.0 <span/> {m?.vulkan?'Vulkan detected':'Vulkan unavailable'} · {m?.quant||'Qwen pending'} · Whisper tiny.en</footer>
    </main>
  </>
}
function Root(){
  const [screen,setScreen]=useState<'reveal'|'lab'|'routing'>('reveal')
  const [reduced,setReduced]=useState<boolean|null>(null)
  const [launch,setLaunch]=useState(window.jarvis.standby ? 'arm' : '')
  useEffect(()=>window.jarvis.onDeskState(state=>{
    if(state==='background' && screen!=='reveal')void window.jarvis.quit()
    if((state==='arm'||state==='listen') && screen!=='reveal'){
      setLaunch(state)
      setScreen('reveal')
    }
  }),[screen])
  const [voiceShortcut,setVoiceShortcut]=useState(0)
  const [studySelection,setStudySelection]=useState<Selection|null>(null)
  useEffect(()=>window.jarvis.onStudy(selection=>{
    setStudySelection(selection)
    setScreen('reveal')
  }),[])
  useEffect(()=>{
    const systemPreference=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
    window.jarvis.getReducedMotion().then(value=>setReduced(value??systemPreference()))
      .catch(()=>setReduced(systemPreference()))
  },[])
  useEffect(()=>window.jarvis.onVoiceShortcut(()=>{
    setScreen('reveal')
    setVoiceShortcut(value=>value+1)
  }),[])
  const deskReady=reduced!==null
  useEffect(()=>{
    if(deskReady) window.jarvis.deskReady()
  },[deskReady])
  if(reduced===null) return null
  if(screen==='lab') return <><button className="return-reveal" onClick={()=>setScreen('reveal')}>← JARVIS interface</button><App/></>
  if(screen==='routing') return <RoutingPanel onBack={()=>setScreen('reveal')}/>
  return <Reveal studySelection={studySelection} onStudyHandled={()=>setStudySelection(null)} initialLaunch={launch} onArmed={()=>setLaunch('')} onLab={()=>setScreen('lab')} onRouting={()=>setScreen('routing')} reduced={reduced} voiceShortcut={voiceShortcut}
      onVoiceShortcutHandled={()=>setVoiceShortcut(0)} onReducedChange={value=>{
      setReduced(value)
      void window.jarvis.setReducedMotion(value).catch(error=>console.error('Could not save motion setting',error))
    }}/>
}
import {setProfileStorage} from './phase08/storage'
setProfileStorage(window.jarvis.gestureStore)
createRoot(document.getElementById('root')!).render(<Root/>)
