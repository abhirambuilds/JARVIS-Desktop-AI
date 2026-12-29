import {OrbitGesture,type OrbitPort} from './orbit-gesture'
import {useEffect,useRef,useState} from 'react'
import {
  ArrowLeft,ArrowRight,ArrowUpRight,Atom,Box,Brush,Calculator,ChevronLeft,Circle,
  Command,Download,Eraser,Grid2X2,Hand,Keyboard,Layers3,LayoutGrid,Minus,
  MousePointer2,Music2,Pause,PenTool,Play,Plus,Presentation,Redo2,Shapes,
  Sparkles,Square,Sun,Trash2,Triangle,Undo2,Volume2,Zap,
} from 'lucide-react'
import {
  BimanualGate,Dwell,MotionGate,classify,
  type GestureEvent,type Motion,type Sign,type Tool,
} from './gesture-engine'
import {Sketch,type Brush as Pen} from './air-ink'
import {
  DEFAULT_MACROS,PhysicsWorld,QUICK_SNIPPETS,applySuggestion,
  evalCalc,noteForHand,suggestWords,
} from './air-apps'
import {clamp,type Point} from './hand-control'
import type {DeskAction} from './desk-commands'
import type {VoiceStatus} from './voice'
import './gesture-tools.css'

const modes:Record<Tool,[string,typeof Brush,string]>={
  desk:['Workspace',Layers3,'Pinch to drag · Two hands to scale · Hold 3 fingers for Radial Menu'],
  menu:['Radial menu',Hand,'Point at any sector on the ring and hold'],
  ink:['Air canvas',Brush,'Pinch draw · 2 fingers erase · Glow, Laser, Auto-shape & Symmetry'],
  keys:['Air keyboard',Keyboard,'Dwell to type · Predictions · Write in Notepad'],
  media:['Media',Volume2,'Swipe tracks · V play/pause · Thumb volume · Circle volume'],
  slides:['Presentation',Presentation,'Swipe slides · V laser · Double-pinch pen · B/W screen'],
  mouse:['Air mouse',MousePointer2,'Point · Tap click · Double-pinch 2× · Middle right-click'],
  model:['3D controls',Box,'Pinch to orbit · Two pinches to pan, zoom and roll · V turntable'],
  windows:['Windows',LayoutGrid,'Swipe snap/max/min · 2-hand spread Task View · Frame snip'],
  physics:['Physics',Atom,'Point attract · Pinch fling · Fist black hole · Palm blast'],
  calc:['Air calc',Calculator,'Dwell keypad · Safe deterministic math'],
  synth:['Air synth',Music2,'Y pitch · X filter · Pinch play · Two hands chord'],
  macros:['Macros',Command,'OK copy · Rock paste · Shaka snip · Gun Task View · Circles'],
}

const RADIAL_TOOLS:Tool[]=['ink','keys','media','mouse','slides','model','windows','physics','calc','synth','macros']
const aliases:Partial<Record<DeskAction,Tool>>={
  gestureMenu:'menu',gestureDesk:'desk',gestureInk:'ink',gestureKeys:'keys',
  gestureMedia:'media',gestureSlides:'slides',gestureMouse:'mouse',gestureModel:'model',
  gestureWindows:'windows',gesturePhysics:'physics',gestureCalc:'calc',
  gestureSynth:'synth',gestureMacros:'macros',
}
const colors=['#59f2ff','#ffc460','#ff7795','#b99aff','#83f9ac','#ffffff']
const names=['Cyan','Amber','Rose','Lilac','Mint','White']
const keyboard=['1234567890','QWERTYUIOP','ASDFGHJKL','ZXCVBNM,./']
const symbols=['!@#$%&*()-','[]{}<>+=_:','?;~^|\'"\\','0123456789']
const CALC_KEYS=['7','8','9','÷','4','5','6','×','1','2','3','−','0','.','(',')','√','^','%','+','C','⌫','=','🔊']

const SIGN_LABELS:Record<Sign,string>={
  point:'POINT',palm:'PALM',two:'PEACE (V)',three:'3 FINGERS',four:'4 FINGERS',fist:'FIST',
  pinch:'PINCH',middle:'MID-PINCH',ring:'RING-PINCH',pinky:'PINKY-PINCH',
  up:'THUMB UP',down:'THUMB DOWN',ok:'OK',rock:'ROCK',shaka:'SHAKA',gun:'FRAME (L)',rest:'',
}

type Workspace={orbit:OrbitPort;handle:(key:DeskAction)=>void;protectedInput:()=>boolean;cancel:()=>void}
type Input={hand:Point[];hands?:Point[][];point:Point;w:number;h:number;now:number;single:boolean;dock:boolean}
type Request={action:string;x?:number;y?:number;text?:string}
type ModeProps={
  active:boolean
  action:{key:DeskAction}|null
  status:VoiceStatus
  workspace:{current:Workspace}
  stop:()=>void
  dispatch:(key:DeskAction)=>void
  speak?:(text:string)=>void
}

function polarSector(cx:number,cy:number,rIn:number,rOut:number,a0:number,a1:number){
  const x1=cx+rOut*Math.cos(a0),y1=cy+rOut*Math.sin(a0)
  const x2=cx+rOut*Math.cos(a1),y2=cy+rOut*Math.sin(a1)
  const x3=cx+rIn*Math.cos(a1),y3=cy+rIn*Math.sin(a1)
  const x4=cx+rIn*Math.cos(a0),y4=cy+rIn*Math.sin(a0)
  const lg=a1-a0>Math.PI?1:0
  return `M${x1.toFixed(1)},${y1.toFixed(1)} A${rOut},${rOut} 0 ${lg} 1 ${x2.toFixed(1)},${y2.toFixed(1)} L${x3.toFixed(1)},${y3.toFixed(1)} A${rIn},${rIn} 0 ${lg} 0 ${x4.toFixed(1)},${y4.toFixed(1)} Z`
}

export function useAirTools({active,status,action,workspace,stop,dispatch,speak}:ModeProps){
  const [mode,setMode]=useState<Tool>('desk')
  const [paused,setPause]=useState(false)
  const [label,setLabel]=useState('')
  const [liveSign,setLiveSign]=useState<string>('')
  const [note,setNote]=useState('')
  const [lower,setLower]=useState(false)
  const [sym,setSym]=useState(false)
  const [grid,setGrid]=useState(true)
  const [paper,setPaper]=useState(false)
  const [autoShape,setAutoShape]=useState(false)
  const [symmetry,setSymmetry]=useState(1)
  const [spin,setSpin]=useState(false)
  const [calcExpr,setCalcExpr]=useState('')
  const [calcOut,setCalcOut]=useState('0')
  const [radialIdx,setRadialIdx]=useState<number>(-1)
  const [frameBox,setFrameBox]=useState<{x:number;y:number;w:number;h:number}|null>(null)
  const [synthNote,setSynthNote]=useState<{name:string;freq:number;cutoff:number;playing:boolean}>({name:'C4',freq:261.63,cutoff:1200,playing:false})
  const [zeroG,setZeroG]=useState(false)
  const [_,draw]=useState(0)

  const panel=useRef<HTMLDivElement>(null)
  const board=useRef<HTMLCanvasElement>(null)
  const physicsCanvas=useRef<HTMLCanvasElement>(null)
  const sketch=useRef(new Sketch()).current
  const gate=useRef(new MotionGate()).current
  const bimanual=useRef(new BimanualGate()).current
  const orbit=useRef(new OrbitGesture()).current
  const dwell=useRef(new Dwell()).current
  const physicsWorld=useRef(new PhysicsWorld(24)).current
  const physicsState=useRef({cursor:null as Point|null,sign:'rest' as Sign,vel:{x:0,y:0}})
  const synthRef=useRef<{ctx:AudioContext;osc:OscillatorNode;osc2:OscillatorNode;filter:BiquadFilterNode;gain:GainNode;gain2:GainNode}|null>(null)

  const engine=useRef({
    fistHeld:false,suspend:0,tap:0,drag:false,lastSend:0,scroll:0,anchor:null as Point|null,button:null as HTMLButtonElement|null,
    eraser:false,mark:0,feedback:0,seen:0,mode:'desk' as Tool,pause:false,epoch:0,
    queue:Promise.resolve(),inFlight:false,fill:0,pen:false,lastSignLabel:'',
  }).current

  const pointerMode=mode==='mouse'||mode==='slides'
  const remote=pointerMode||mode==='macros'||mode==='windows'
  const enabled=active&&!status.pendingApproval
  const current=useRef({enabled,preview:status.previewActions})
  current.current={enabled,preview:status.previewActions}

  function feedback(message:string){
    if(!message)return
    setLabel(message)
    clearTimeout(engine.feedback)
    engine.feedback=window.setTimeout(()=>setLabel(''),2600)
  }

  function stopSynth(){
    const s=synthRef.current
    synthRef.current=null
    if(s){
      try{s.osc.stop();s.osc2.stop();void s.ctx.close().catch(()=>{})}catch{}
    }
    setSynthNote(prev=>prev.playing?{...prev,playing:false}:prev)
  }

  function ensureSynth(){
    if(synthRef.current) return synthRef.current
    const ctx=new AudioContext()
    const osc=ctx.createOscillator()
    const osc2=ctx.createOscillator()
    const filter=ctx.createBiquadFilter()
    const gain=ctx.createGain()
    const gain2=ctx.createGain()
    osc.type='triangle'
    osc2.type='sine'
    filter.type='lowpass'
    filter.frequency.value=1200
    filter.Q.value=4.5
    gain.gain.value=0.0
    gain2.gain.value=0.0
    osc.connect(filter)
    osc2.connect(gain2).connect(filter)
    filter.connect(gain).connect(ctx.destination)
    osc.start()
    osc2.start()
    const bundle={ctx,osc,osc2,filter,gain,gain2}
    synthRef.current=bundle
    return bundle
  }

  function send(action:string,p?:Point,text?:string){
    if(!current.current.enabled&&action!=='release')return
    const move=action==='move'||action==='drag'
    if(move&&(engine.inFlight||performance.now()-engine.lastSend<40))return
    if(move){engine.lastSend=performance.now();engine.inFlight=true}
    const body:Request={action,...(p?{x:p.x,y:p.y}:{}),...(text?{text}:{})}
    const epoch=engine.epoch
    const slides=mode==='slides'&&['move','press','drag'].includes(action)
    const preview=current.current.preview
    engine.queue=engine.queue.then(async()=>{
      try{
        if(action!=='release'&&(epoch!==engine.epoch||!current.current.enabled))return
        const res=await fetch('/voice/gesture',{method:'POST',signal:AbortSignal.timeout(1300),
          headers:{Authorization:'Bearer '+location.hash.slice(1),'Content-Type':'application/json'},
          body:JSON.stringify({...body,...(slides?{slides}:{}),preview:preview||current.current.preview})})
        if(!res.ok)throw Error()
        const data=await res.json()
        if(epoch===engine.epoch&&action!=='release'&&(!move||data.message&&!data.message.startsWith('Preview')))feedback(data.message)
      }catch{if(epoch===engine.epoch)feedback('Control unavailable')}
      finally{if(move)engine.inFlight=false}
    })
  }

  function repaint(){if(board.current)sketch.paint(board.current)}
  function endStroke(){
    if(!sketch.active)return
    sketch.end()
    repaint()
    draw(n=>n+1)
  }
  function unhover(){
    engine.button?.removeAttribute('data-aim')
    engine.button=null
    dwell.reset()
  }
  function reset(){
    engine.epoch++
    if(engine.drag)send('release')
    engine.drag=false
    clearTimeout(engine.tap)
    gate.reset()
    bimanual.reset()
    orbit.reset()
    if(synthRef.current)stopSynth()
    unhover()
    endStroke()
    setFrameBox(null)
    setRadialIdx(-1)
    physicsState.current={cursor:null,sign:'rest',vel:{x:0,y:0}}
    engine.anchor=null
    engine.mark=0
    engine.seen=0
    engine.suspend=performance.now()+360
  }
  function switchTool(next:Tool){
    reset()
    workspace.current.cancel()
    if(engine.mode==='slides'&&engine.pen)send('pointer')
    if(engine.mode==='synth'&&next!=='synth')stopSynth()
    engine.pen=false
    if(engine.pause)workspace.current.handle("resumeHands")
    engine.mode=next
    engine.pause=false
    setMode(next)
    setPause(false)
    setLabel('')
    if(next==='model')workspace.current.handle('modelPanel')
  }
  function togglePause(){
    reset()
    workspace.current.cancel()
    stopSynth()
    engine.pause=!engine.pause
    workspace.current.handle(engine.pause?"pauseHands":"resumeHands")
    setPause(engine.pause)
  }
  function ink(action:string){
    endStroke()
    if(action==='undo')sketch.undo()
    if(action==='redo')sketch.redo()
    if(action==='clear')sketch.clear()
    if(action==='save'&&board.current){
      if(status.previewActions){feedback('Preview · No file saved');return}
      const out=document.createElement('canvas')
      out.width=board.current.width;out.height=board.current.height
      const ctx=out.getContext('2d')!
      if(paper){ctx.fillStyle='#071324';ctx.fillRect(0,0,out.width,out.height)}
      ctx.drawImage(board.current,0,0)
      void window.jarvis.saveDrawing(out.toDataURL()).then(feedback).catch(()=>feedback('Could not save drawing'))
    }
    repaint();draw(n=>n+1)
  }

  function pressCalc(k:string){
    if(k==='C'){setCalcExpr('');setCalcOut('0');return}
    if(k==='⌫'){
      setCalcExpr(prev=>{
        const next=prev.slice(0,-1)
        setCalcOut(next?evalCalc(next):'0')
        return next
      })
      return
    }
    if(k==='='){
      const res=evalCalc(calcExpr)
      setCalcOut(res)
      if(res!=='Error') setCalcExpr(res)
      return
    }
    if(k==='🔊'){
      const res=calcExpr?evalCalc(calcExpr):calcOut
      if(res!=='Error'&&speak) speak(`The answer is ${res}.`)
      return
    }
    setCalcExpr(prev=>{
      const next=(prev+k).slice(0,48)
      const val=evalCalc(next)
      if(val!=='Error') setCalcOut(val)
      return next
    })
  }

  useEffect(()=>{
    if(!active){reset();stopSynth();setMode('desk');setPause(false);engine.mode='desk';engine.pause=false;return}
    if(!enabled){switchTool('desk');return}
    if(!action)return
    const key=action.key
    const tool=aliases[key]
    if(tool)switchTool(tool)
    else if(key.startsWith('ink')&&mode==='ink')ink(key.slice(3).toLowerCase())
    else if(key==='pauseHands'||key==='resumeHands'){
      reset();stopSynth();engine.pause=key==='pauseHands';setPause(engine.pause)
    }else if(!['preview','noPreview'].includes(key))switchTool('desk')
  },[action,active,enabled])

  useEffect(()=>{
    if(!remote||!enabled)return
    void window.jarvis.setGestureOverlay(true).catch(()=>switchTool('desk'))
    return ()=>{void window.jarvis.setGestureOverlay(false)}
  },[remote,enabled])

  useEffect(()=>{if(mode==='ink')repaint()},[mode])

  // Animate fading laser strokes while in Air Canvas.
  useEffect(()=>{
    if(mode!=='ink') return
    let raf=0
    const tick=()=>{
      if(sketch.hasLaser){
        sketch.pruneLaser()
        repaint()
      }
      raf=requestAnimationFrame(tick)
    }
    raf=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(raf)
  },[mode])

  // Cap simulation rendering while camera and local speech are active.
  useEffect(()=>{
    if(mode!=='physics') return
    let raf=0
    let last=performance.now()
    const tick=(now:number)=>{
      if(now-last<32){raf=requestAnimationFrame(tick);return}
      const dt=(now-last)/1000
      last=now
      const ps=physicsState.current
      physicsWorld.step(ps.cursor,ps.sign,ps.vel,dt)
      const canvas=physicsCanvas.current
      if(canvas){
        const ctx=canvas.getContext('2d')
        if(ctx){
          const w=canvas.width,h=canvas.height
          ctx.clearRect(0,0,w,h)
          // Subtle orbital crosshair grid
          ctx.strokeStyle='rgba(70,210,255,0.08)'
          ctx.lineWidth=1
          ctx.beginPath()
          ctx.arc(w/2,h/2,Math.min(w,h)*0.34,0,Math.PI*2)
          ctx.stroke()

          if(physicsWorld.shockwave>0.02 && ps.cursor){
            ctx.beginPath()
            ctx.arc(ps.cursor.x*w,ps.cursor.y*h,(1-physicsWorld.shockwave)*w*0.35,0,Math.PI*2)
            ctx.strokeStyle=`rgba(95,244,255,${physicsWorld.shockwave*0.8})`
            ctx.lineWidth=4
            ctx.stroke()
          }
          if(ps.cursor){
            ctx.beginPath()
            ctx.arc(ps.cursor.x*w,ps.cursor.y*h,ps.sign==='fist'?42:ps.sign==='palm'?56:26,0,Math.PI*2)
            ctx.strokeStyle=ps.sign==='fist'?'rgba(255,140,80,0.65)':ps.sign==='palm'?'rgba(140,255,220,0.55)':'rgba(90,235,255,0.45)'
            ctx.lineWidth=2
            ctx.stroke()
          }
          for(const o of physicsWorld.orbs){
            const ox=o.x*w,oy=o.y*h,rad=o.r*Math.min(w,h)
            const g=ctx.createRadialGradient(ox-rad*0.25,oy-rad*0.25,1,ox,oy,rad*1.4)
            g.addColorStop(0,'#ffffff')
            g.addColorStop(0.35,`hsla(${o.hue},95%,68%,0.95)`)
            g.addColorStop(1,`hsla(${o.hue},95%,52%,0.0)`)
            ctx.fillStyle=g
            ctx.beginPath()
            ctx.arc(ox,oy,rad*1.4,0,Math.PI*2)
            ctx.fill()
          }
        }
      }
      raf=requestAnimationFrame(tick)
    }
    raf=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(raf)
  },[mode])

  useEffect(()=>()=>{
    clearTimeout(engine.feedback)
    clearTimeout(engine.tap)
    engine.epoch++
    stopSynth()
    if(engine.drag)send('release')
  },[])

  useEffect(()=>{
    if(!active)return
    function escape(e:KeyboardEvent){
      if(e.key==='Escape'&&engine.mode!=='desk'&&!status.pendingApproval){
        e.stopImmediatePropagation();switchTool('desk')
      }
    }
    window.addEventListener('keydown',escape,true)
    return ()=>window.removeEventListener('keydown',escape,true)
  },[active,status.pendingApproval])

  function hit(p:Point,now:number,sign:string){
    const button=document.elementFromPoint(p.x,p.y)?.closest<HTMLButtonElement>('button[data-air]')
    if(!button||button.disabled||!panel.current?.contains(button)||sign!=='point'){
      unhover()
      return false
    }
    if(engine.button!==button)unhover()
    engine.button=button
    const result=dwell.update(button.dataset.air!,now,button.dataset.air==='notepad'?1200:640)
    button.dataset.aim='1'
    button.style.setProperty('--hold',String(result.progress))
    engine.fill=result.progress
    if(result.fire)button.click()
    return true
  }

  function pointer(m:Motion,now:number){
    const {event,sign,point}=m
    const pos={x:clamp((point.x-.105)/.79,0,1),y:clamp((point.y-.12)/.76,0,1)}
    if(event==='release'||event==='lost'){
      engine.drag=false;send('release');return
    }
    if(event==='left'||event==='right'){
      send(mode==='mouse'?'switch app':event==='left'?'next slide':'previous slide')
      return
    }
    if(mode==='slides'){
      if(event==='two'){engine.pen=false;send('laser');return}
      if(event==='doublePinch'){
        engine.pen=!engine.pen
        send(engine.pen?'pen':'laser')
        feedback(engine.pen?'Pen ink':'Laser pointer')
        return
      }
      if(event==='cw'){send('next slide');return}
      if(event==='ccw'){send('previous slide');return}
      if(event==='up'||event==='down'){send(event==='up'?'first slide':'last slide');return}
    }
    if(event==='press'){
      clearTimeout(engine.tap)
      if(mode==='slides'){send('pen');engine.pen=true}
      engine.drag=true;send('press',pos);return
    }
    if(engine.drag){send('drag',pos);return}
    if(event==='doublePinch'&&mode==='mouse'){clearTimeout(engine.tap);send('double',pos);feedback('Double click');return}
    if(event==='middle'&&mode==='mouse')send('right',pos)
    else if(event==='tap'&&mode==='mouse'){
      clearTimeout(engine.tap)
      engine.tap=window.setTimeout(()=>send('tap',pos),470)
    }
    else if(sign==='point')send('move',pos)
    else if(sign==='two'&&mode==='mouse'){
      if(engine.anchor&&Math.abs(point.y-engine.anchor.y)>.065&&now-engine.scroll>135){
        send(point.y>engine.anchor.y?'scroll down':'scroll up',pos)
        engine.scroll=now;engine.anchor=point
      }
      engine.anchor??=point
    }
    if(sign!=='two')engine.anchor=null
  }

  function runMacro(event:GestureEvent){
    const hit=DEFAULT_MACROS.find(m=>m.gesture===event)
    if(!hit) return
    send(hit.action)
    feedback(`${hit.label} → ${hit.action}`)
  }

  function frame({hand,hands,point,w,h,now,single,dock}:Input){
    engine.fill=0
    const passive=mode==='desk'&&!paused
    if(!enabled||now<engine.suspend)return !passive
    if((!paused&&workspace.current.protectedInput())||(passive&&dock)){
      if(engine.seen)reset()
      return !passive
    }

    if(paused&&!single)return true
    if(mode==='model'&&!paused){
      const grips=hands??[hand]
      if(grips.length&&grips.every(h=>classify(h,gate.sign)==='pinch')){
        engine.seen=now
        gate.reset()
        const delta=orbit.sample(grips.map(h=>h[8]),w,h,now)
        if(delta)workspace.current.orbit.current?.(delta)
        setLiveSign(single?'ORBIT':'PAN / ROLL / ZOOM')
        engine.lastSignLabel=''
        return true
      }
      orbit.reset()
    }
    // Handle Bimanual (Two-Hand) gestures in Windows, Synth, Model, or passive Desk modes.
    if(!single && hands && hands.length>=2){
      const s1=classify(hands[0],gate.sign)
      const s2=classify(hands[1])
      const bi=bimanual.sample(hands[0],s1,hands[1],s2,w,h,now)
      setFrameBox(mode==='windows'?(bi.frameRect??null):null)
      if(mode==='windows'){
        if(bi.event==='spread'){send('task view');feedback('Two-hand spread → Task View');return true}
        if(bi.event==='clap'){send('show desktop');feedback('Two-hand clap → Desktop');return true}
        if(bi.event==='frame'){send('screenshot');feedback('Two-hand frame → Snip');return true}
      }
      if(mode==='synth' && synthRef.current){
        const shimmer=clamp((bi.distance-0.15)*0.14,0,0.09)
        synthRef.current.gain2.gain.setTargetAtTime(shimmer,synthRef.current.ctx.currentTime,0.04)
      }
      if(mode==='windows' || mode==='synth') return true
      if(engine.seen)reset()
      return !passive
    }
    setFrameBox(null)
    bimanual.reset()
    if(synthRef.current)synthRef.current.gain2.gain.setTargetAtTime(0,synthRef.current.ctx.currentTime,.04)

    if(!single){
      if(engine.seen)reset()
      return !passive
    }

    engine.seen=now
    const sign=classify(hand,gate.sign)
    const m=gate.sample({x:point.x/w,y:point.y/h,sign},now,mode)
    const cursor={x:m.point.x*w,y:m.point.y*h}
    const event=m.event
    engine.fill=m.progress

    const badge=(event==='cw'?'CIRCLE CW':event==='ccw'?'CIRCLE CCW':event==='doublePinch'?'DOUBLE PINCH':SIGN_LABELS[sign])
    if(badge!==engine.lastSignLabel){
      engine.lastSignLabel=badge
      setLiveSign(badge)
    }

    if(sign!=='fist')engine.fistHeld=false
    if(event==='pause'&&!engine.fistHeld){engine.fistHeld=true;togglePause();return true}
    if(paused)return true
    if(event==='menu'){switchTool(mode==='menu'?'desk':'menu');return true}
    if(event==='palm'&&(status.stage==='speaking'||status.stage==='processing')){stop();return true}

    // Use the displayed SVG bounds for both pointer and hand input.
    if(mode==='menu'){
      const box=panel.current?.querySelector('.air-radial')?.getBoundingClientRect()
      if(!box)return true
      const cx=box.left+box.width/2,cy=box.top+box.height/2
      const unit=Math.min(box.width,box.height)/560
      const dx=cursor.x-cx, dy=cursor.y-cy
      const dist=Math.hypot(dx,dy)
      if(dist>=108*unit && dist<=242*unit && sign==='point'){
        const ang=((Math.atan2(dy,dx)+Math.PI/2)+(Math.PI*2))%(Math.PI*2)
        const idx=Math.floor((ang/(Math.PI*2))*RADIAL_TOOLS.length)%RADIAL_TOOLS.length
        setRadialIdx(idx)
        const d=dwell.update('radial-'+RADIAL_TOOLS[idx],now,620)
        engine.fill=d.progress
        if(d.fire){switchTool(RADIAL_TOOLS[idx]);return true}
        return true
      }else{
        if(radialIdx!==-1) setRadialIdx(-1)
      }
      if(hit(cursor,now,sign)) return true
      return true
    }

    if(!remote && mode!=='physics' && mode!=='synth' && hit(cursor,now,sign)){endStroke();return true}
    if(passive) return sign==='three'||sign==='fist'||sign==='ok'||sign==='shaka'||sign==='rock'
    if(pointerMode){pointer(m,now);return true}

    if(mode==='ink'&&board.current){
      if(event==='ok'){sketch.autoShape=!sketch.autoShape;setAutoShape(sketch.autoShape);feedback(sketch.autoShape?'Auto-shape ON':'Auto-shape OFF')}
      if(event==='shaka'){const next=sketch.symmetry===1?2:sketch.symmetry===2?4:sketch.symmetry===4?6:1;sketch.symmetry=next;setSymmetry(next);feedback(`Symmetry ${next}×`)}
      if(event==='ccw'){ink('undo');feedback('Circle CCW → Undo')}
      if(event==='cw'){ink('redo');feedback('Circle CW → Redo')}
      const rect=board.current.getBoundingClientRect()
      const x=(cursor.x-rect.x)/rect.width,y=(cursor.y-rect.y)/rect.height
      if(x>=0&&x<=1&&y>=0&&y<=1&&(sign==='pinch'||sign==='two')){
        if(sketch.active&&engine.eraser!==(sign==='two'))endStroke()
        engine.eraser=sign==='two'
        sketch.add({x,y},engine.eraser)
        repaint()
        if(sketch.full)feedback('Canvas full · Save or undo')
      }else endStroke()
    }

    if(mode==='media'){
      if(event==='left'||event==='right')send(event==='left'?'next track':'previous track')
      if(event==='two')send('play pause')
      if(event==='up'||event==='down')send('volume '+event)
      if(event==='cw'){send('volume up');feedback('Circle CW → Volume +')}
      if(event==='ccw'){send('volume down');feedback('Circle CCW → Volume −')}
      if(sign==='pinch'){
        if(engine.anchor&&Math.abs(m.point.y-engine.anchor.y)>.095&&now-engine.scroll>360){
          send(m.point.y>engine.anchor.y?'dimmer':'brighter')
          engine.scroll=now;engine.anchor=m.point
        }
        engine.anchor??=m.point
      }else engine.anchor=null
    }

    if(mode==='model'){
      if(event==='left'||event==='right')workspace.current.handle(event==='left'?'turnLeft':'turnRight')
      if(event==='up'||event==='down')workspace.current.handle(event==='up'?'closerPart':'fartherPart')
      if(event==='two'){workspace.current.handle(spin?'stopSpin':'spinPart');setSpin(!spin)}
      if(event==='cw'){workspace.current.handle('turnRight');feedback('Spin CW')}
      if(event==='ccw'){workspace.current.handle('turnLeft');feedback('Spin CCW')}
    }

    if(mode==='windows'){
      if(event==='left'){send('snap left');feedback('Snap left')}
      if(event==='right'){send('snap right');feedback('Snap right')}
      if(event==='up'){send('maximize window');feedback('Maximize')}
      if(event==='down'){send('minimize window');feedback('Minimize')}
      if(event==='two'){send('task view');feedback('Task View')}
      if(event==='four'){send('show desktop');feedback('Show desktop')}
      if(event==='shaka'){send('screenshot');feedback('Snipping Tool')}
      if(event==='rock'){send('next desktop');feedback('Next desktop')}
    }

    if(mode==='physics'){
      physicsState.current={cursor:m.point,sign,vel:m.rawVelocity}
      if(event==='palm'){physicsWorld.blast(m.point.x,m.point.y);feedback('Shockwave blast')}
      if(event==='two'){physicsWorld.burst(m.point.x,m.point.y,8);feedback('Orb burst')}
      if(event==='cw'){physicsWorld.vortexDir=1.2;feedback('Orbital vortex CW')}
      if(event==='ccw'){physicsWorld.vortexDir=-1.2;feedback('Orbital vortex CCW')}
      if(event==='shaka'){physicsWorld.zeroG=!physicsWorld.zeroG;setZeroG(physicsWorld.zeroG);feedback(physicsWorld.zeroG?'Zero-G ON':'Gravity ON')}
      if(hit(cursor,now,sign)) return true
    }

    if(mode==='synth'){
      const noteInfo=noteForHand(m.point.x,m.point.y)
      const activePlay=sign==='pinch'||sign==='point'||sign==='palm'
      if(activePlay){
        const s=ensureSynth()
        const t=s.ctx.currentTime
        s.osc.frequency.setTargetAtTime(noteInfo.freq,t,0.035)
        s.osc2.frequency.setTargetAtTime(noteInfo.freq*1.5,t,0.035)
        s.filter.frequency.setTargetAtTime(noteInfo.cutoff,t,0.04)
        s.gain.gain.setTargetAtTime(sign==='pinch'?0.14:0.06,t,0.04)
        setSynthNote({...noteInfo,playing:true})
      }else if(synthRef.current){
        synthRef.current.gain.gain.setTargetAtTime(0,synthRef.current.ctx.currentTime,0.05)
        setSynthNote(prev=>prev.playing?{...prev,playing:false}:prev)
      }
      if(hit(cursor,now,sign)) return true
    }

    if(mode==='macros' && event){
      runMacro(event)
    }
    return true
  }

  const api=useRef({frame,reset,exclusive:false,progress:0,leave:()=>{}})
  api.current={frame,reset,exclusive:mode!=='desk'||paused,get progress(){return engine.fill},leave:()=>switchTool('desk')}

  const button=(key:string,title:string,fn:()=>void,Icon?:typeof Brush,selected=false)=>
    <button key={key} type="button" aria-label={title} title={title} aria-pressed={selected} data-air={key} onClick={fn}>{Icon?<Icon size={16}/>:title}</button>
  const effect=(key:string,Icon?:typeof Brush)=>button(key,key,()=>send(key),Icon)
  const suggestions=mode==='keys'?suggestWords(note):[]

  const tools=<div ref={panel} className="air-interface" hidden={!active||!!status.pendingApproval} data-tool={mode}>
    {frameBox&&<div className="air-frame-box" style={{left:frameBox.x*100+'%',top:frameBox.y*100+'%',width:frameBox.w*100+'%',height:frameBox.h*100+'%'}}><span>FRAME SNIP</span></div>}
    {liveSign&&!remote&&<div className="air-sign-badge" aria-live="polite"><Sparkles size={12}/> {liveSign}</div>}

    {remote?<div className="air-remote">
      <div><strong>{paused?'Paused':modes[mode][0]}</strong>
        {button('back','Back to tools',()=>switchTool('menu'),ChevronLeft)}
        {button('leave','Exit tool',()=>switchTool('desk'))}
      </div>
      <small>{label||(paused?'Hold fist to resume':modes[mode][2])}</small>
      {mode==='slides'&&<div className="air-remote-row">
        {effect('black screen')}{effect('white screen')}{effect('clear ink')}{effect('laser')}
      </div>}
      {mode==='macros'&&<small>V play · 4 new tab · Circles undo/redo · Thumb volume</small>}
      {mode==='windows'&&<small>Palm swipe to snap · V Task View · 4 show desktop</small>}
      <small>3 fingers for radial menu · Fist to pause</small>
    </div>:<>
      <div className="air-launch">
        {button('tools',mode==='menu'?'Close tools':'Radial menu',()=>switchTool(mode==='menu'?'desk':'menu'),mode==='menu'?ChevronLeft:Hand)}
        <span><b>{paused?'Hands paused':mode==='desk'?'Gesture tools':modes[mode][0]}</b>
        <small>{paused?'Hold fist to resume':'Hold 3 fingers'}</small></span>
        {button('pause',paused?'Resume hands':'Pause hands',togglePause,paused?Play:Pause)}
      </div>

      {mode==='menu'&&<section className="air-radial-wrap">
        <svg className="air-radial" viewBox="0 0 560 560" aria-label="Halo radial gesture menu">
          <defs>
            <radialGradient id="jarvisRadGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(60,220,255,0.22)"/>
              <stop offset="100%" stopColor="rgba(4,16,32,0)"/>
            </radialGradient>
          </defs>
          <circle className="air-rail" cx="280" cy="280" r="257" fill="none" stroke="#79edff88" strokeWidth="5" strokeDasharray="1 7"/>
          <circle cx="280" cy="280" r="245"  fill="url(#jarvisRadGlow)" stroke="rgba(70,220,255,0.25)" strokeDasharray="6 8"/>
          <circle cx="280" cy="280" r="96" fill="rgba(4,16,32,0.78)" stroke="rgba(90,235,255,0.55)" strokeWidth="1.5"/>
          {RADIAL_TOOLS.map((key,i)=>{
            const step=(Math.PI*2)/RADIAL_TOOLS.length
            const a0=-Math.PI/2+i*step+0.03
            const a1=-Math.PI/2+(i+1)*step-0.03
            const mid=(a0+a1)/2
            const lx=280+176*Math.cos(mid),ly=280+176*Math.sin(mid)
            const activeSec=radialIdx===i
            const Glyph=modes[key][1]
            return <g key={key} className={'rad-sector'+(activeSec?' is-active':'')} onClick={()=>switchTool(key)}>
              <path d={polarSector(280,280,108,242,a0,a1)}/>
              <Glyph x={lx-10} y={ly-20} width={20} height={20} strokeWidth={1.65} color={activeSec?'#fff':'#70e5ff'}/>
              <text x={lx} y={ly+14} textAnchor="middle" dominantBaseline="middle">{modes[key][0]}</text>
            </g>
          })}
          <text x="280" y="274" textAnchor="middle" className="rad-center-title">HALO</text>
          <text x="280" y="294" textAnchor="middle" className="rad-center-sub">{radialIdx>=0?modes[RADIAL_TOOLS[radialIdx]][0]:'POINT SECTOR'}</text>
        </svg>
        <div className="air-row air-radial-foot">
          {button('desk','Workspace',()=>switchTool('desk'))}
          {button('train','Train gestures',()=>{switchTool('desk');dispatch('trainer')})}
          {button('practice','Gesture practice',()=>{switchTool('desk');dispatch('practice')})}
        </div>
      </section>}

      {mode==='ink'&&<>
        <canvas ref={board} className={'air-board'+(grid?' gridded':'')+(paper?' paper':'')} width="1600" height="900" aria-label="Air drawing"/>
        <div className="air-row air-pens">
          {([
            ['pen',PenTool],['glow',Sparkles],['laser',Zap],['erase',Eraser],
            ['line',Minus],['arrow',ArrowUpRight],['box',Square],['circle',Circle],['triangle',Triangle],
          ] as [Pen,typeof Brush][]).map(([key,Icon])=>button(key,key,()=>{sketch.brush=key;draw(v=>v+1)},Icon,sketch.brush===key))}
          {colors.map((c,i)=><button key={c} data-air={c} aria-label={names[i]} aria-pressed={c===sketch.color} onClick={()=>{sketch.color=c;if(sketch.brush==='erase')sketch.brush='pen';draw(v=>v+1)}}><i style={{background:c}}/></button>)}
          {button('smaller','Thinner',()=>{sketch.size=Math.max(2,sketch.size-3);draw(v=>v+1)},Minus)}
          <b>{sketch.size}</b>{button('larger','Thicker',()=>{sketch.size=Math.min(32,sketch.size+3);draw(v=>v+1)},Plus)}
        </div>
        <div className="air-row air-actions">
          {button('autoshape',autoShape?'Auto-shape ON':'Auto-shape',()=>{sketch.autoShape=!sketch.autoShape;setAutoShape(sketch.autoShape)},Shapes,autoShape)}
          {button('sym',`Sym ${symmetry}×`,()=>{const n=symmetry===1?2:symmetry===2?4:symmetry===4?6:1;sketch.symmetry=n;setSymmetry(n)},undefined,symmetry>1)}
          {button('undo','Undo',()=>ink('undo'),Undo2)}
          {button('redo','Redo',()=>ink('redo'),Redo2)}
          {button('grid','Grid',()=>setGrid(!grid),Grid2X2,grid)}
          {button('paper','Opaque',()=>setPaper(!paper),Layers3,paper)}
          {button('clear','Clear',()=>ink('clear'),Trash2)}
          {button('save','Export PNG',()=>ink('save'),Download)}
        </div>
      </>}

      {mode==='keys'&&<section className="air-keyboard">
        <output>{note||'Point and hold over a key…'}<i/></output>
        <div className="air-row air-suggest">
          {suggestions.map(w=>button('sug-'+w,w,()=>setNote(prev=>prev.trim().match(/[a-zA-Z]{2,}$/)?applySuggestion(prev,w):((prev+w+' ').slice(0,320)))))}
          {QUICK_SNIPPETS.map(s=>button('snip-'+s.label,s.label,()=>setNote(prev=>(prev+s.text).slice(0,320))))}
        </div>
        {(sym?symbols:keyboard).map((row,i)=><div key={i} className="air-row">
          {[...row].map(c=>{const key=lower?c.toLowerCase():c;return button(key,key,()=>setNote(prev=>(prev+key).slice(0,320)))})}
        </div>)}
        <div className="air-row">
          {button('case',lower?'ABC':'abc',()=>setLower(!lower))}
          {button('sym',sym?'Letters':'Symbols',()=>setSym(!sym))}
          {button('space','Space',()=>setNote(p=>(p+' ').slice(0,320)))}
          {button('back','Backspace',()=>setNote(p=>p.slice(0,-1)),ArrowLeft)}
          {button('copy','Copy',()=>send('copy'))}
          {button('paste','Paste',()=>send('paste'))}
          {button('notepad','Write in Notepad',()=>{if(note.trim())send('notepad',undefined,note);else feedback('Type a note first')})}
        </div>
      </section>}

      {mode==='media'&&<section className="air-media">
        <small>PLAYBACK　/　SYSTEM</small>
        <h2>Media controls</h2>
        <p>Swipe open hand for tracks · Peace sign play/pause · Thumb or Circle CW/CCW for volume · Pinch vertically for brightness.</p>
        <div className="air-row">{effect('previous track',ArrowLeft)}{effect('play pause',Play)}{effect('next track',ArrowRight)}</div>
        <div className="air-row">{effect('volume down',Minus)}{effect('toggle mute',Volume2)}{effect('volume up',Plus)}</div>
        <div className="air-row">{effect('dimmer',Minus)}<Sun/>{effect('brighter',Plus)}</div>
      </section>}

      {mode==='model'&&<div className="air-row air-actions">
        {(['previousPart','nextPart','meshView','solidView','resetPart','printPreview'] as DeskAction[]).map((key,i)=>button(key,['Previous','Next','Wireframe','Solid','Reset','Preview'][i],()=>{workspace.current.handle(key);if(key==='resetPart')setSpin(false)}))}
      </div>}



      {mode==='physics'&&<>
        <canvas ref={physicsCanvas} className="air-physics-canvas" width="960" height="540" aria-label="Orbital physics sandbox"/>
        <div className="air-row air-actions">
          {button('phy-burst','Burst',()=>physicsWorld.burst(0.5,0.4,8),Sparkles)}
          {button('phy-blast','Blast',()=>physicsWorld.blast(0.5,0.45),Zap)}
          {button('phy-g',zeroG?'Gravity ON':'Zero-G',()=>{physicsWorld.zeroG=!physicsWorld.zeroG;setZeroG(physicsWorld.zeroG)},Atom,zeroG)}
          {button('phy-reset','Reset',()=>physicsWorld.seed(24),Trash2)}
        </div>
      </>}

      {mode==='calc'&&<section className="air-calc">
        <div className="air-calc-screen">
          <small>{calcExpr||'0'}</small>
          <strong>{calcOut}</strong>
        </div>
        <div className="air-calc-grid">
          {CALC_KEYS.map(k=>button('c-'+k,k,()=>pressCalc(k)))}
        </div>
      </section>}

      {mode==='synth'&&<section className="air-media air-synth">
        <small>WEB AUDIO　/　THEREMIN</small>
        <h2>{synthNote.name} · {synthNote.freq.toFixed(0)} Hz</h2>
        <p>Move hand up/down for pitch, left/right for filter cutoff ({synthNote.cutoff} Hz). Pinch sustains louder. Two hands add harmonic chord.</p>
        <div className="air-synth-bar"><i style={{width:`${clamp((synthNote.cutoff-350)/3400,0,1)*100}%`}}/></div>
        <div className="air-row">
          {button('synth-stop',synthNote.playing?'Silence':'Ready',()=>stopSynth(),synthNote.playing?Pause:Music2)}
          {button('synth-exit','Exit synth',()=>switchTool('desk'))}
        </div>
      </section>}



      {(label||mode!=='desk'||paused)&&<output className="air-tip">{paused?'Hands paused · Hold fist to resume':label||modes[mode][2]}</output>}
    </>}
  </div>
  return {api,tools,mode,paused}
}
