import {useEffect,useRef,useState,useMemo} from 'react'
import {Canvas,useFrame} from '@react-three/fiber'
import type {Group} from 'three'
import type {HandLandmarker} from '@mediapipe/tasks-vision'
import {Orbit,Hand,AudioLines,Play,Pause,Layers,ArrowLeft,ArrowRight,Minus,Plus,RotateCcw,RotateCw,Scan,LayoutGrid,CameraOff,Mic} from 'lucide-react'
import {deskCommands,type DeskAction} from './desk-commands'
import {homePose,clamp,fingertip,distance,project,Grip,type Finger,type Pose} from './hand-control'
import type {VoiceStatus} from './voice'
import './halo.css'

const models=['Orbital drive','Flux knot','Crystal lattice']
const dock = [['previous',ArrowLeft],['smaller',Minus],['left',RotateCcw],['reset',Scan],
  ['right',RotateCw],['bigger',Plus],['next',ArrowRight]] as const
const joints = [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]]
function Sculpture({id,pose,reduced,wireframe}:{id:number;pose:Pose;reduced:boolean;wireframe:boolean}){
  const group=useRef<Group>(null)
  const spin=useRef(0)
  const orbit=useRef<Group>(null)
  const age=useRef(0)
  const points=useMemo(()=>{
    const coords=[]
    for(let i=0;i<1300;i++){
      const phase=i*2.39996
      const radius=1.84+.25*Math.sin(i*8.72)
      coords.push(Math.cos(phase)*radius,Math.sin(i*47.21)*.15,Math.sin(phase)*radius)
    }
    return new Float32Array(coords)
  },[])
  useFrame((state,dt)=>{
    const g=group.current
    if(!g)return
    if(!reduced) spin.current+=Math.min(dt,.06)*.32
    age.current+=Math.min(dt,.05)
    if(orbit.current){
      orbit.current.rotation.set(.23+Math.sin(spin.current)*.27,spin.current*1.7,-.19)
    }
    g.rotation.set(.48,spin.current+pose.angle,pose.angle*.35)
    const {width,height}=state.viewport
    g.position.set((pose.x-.5)*width,(.5-pose.y)*height,0)
    const arrival=reduced?1:1-Math.pow(1-Math.min(age.current*1.6,1),4)
    g.scale.setScalar(height*.109*pose.size*arrival)
  })
  return <group ref={group}>
    <group ref={orbit}>
      <points>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[points,3]}/></bufferGeometry>
        <pointsMaterial size={.012} transparent opacity={.86} color="#92f8ff" depthWrite={false}/>
      </points>
      {[1.71,1.78,2.12].map((radius,i)=><mesh key={radius} rotation={[Math.PI/2,0,i*1.4]}>
        <torusGeometry args={[radius,i===1?.012:.004,5,132,Math.PI*(1.12+i*.33)]}/>
        <meshBasicMaterial color={i===1?'#ffbb61':'#84faff'} transparent opacity={.78}/>
      </mesh>)}
    </group>
    {id===0 && <>
      {Array.from({length:3},(_,i)=><mesh key={i} rotation={[i*1.047,.34*i,0]}>
        <torusGeometry args={[1.5,.017,8,100]}/><meshStandardMaterial color="#7cfaff" emissive="#146ab9"/>
      </mesh>)}
      {Array.from({length:12},(_,i)=><group key={i} rotation={[0,0,i*Math.PI/6]}>
        <mesh position={[1.12,0,0]} rotation={[.4,.2,.45]}><boxGeometry args={[.46,.21,.66]}/><meshStandardMaterial color="#1695c5" wireframe={wireframe} metalness={.69} roughness={.24}/></mesh>
      </group>)}
    </>}
    {(wireframe?[true]:[false,true]).map(wire=><mesh key={String(wire)} scale={wire?1.018:1}>
      {id===1?<torusKnotGeometry args={[.94,.27,112,12]}/>:<icosahedronGeometry args={[id===0?.82:1.53,id===0?2:1]}/>}
      {wire?<meshBasicMaterial color="#78f5ff" wireframe transparent opacity={.64}/>:
        <meshStandardMaterial color="#0981ca" emissive="#00204d" metalness={.48} roughness={.28} flatShading/>}
    </mesh>)}
  </group>
}

export function HaloDesk({status,action,dispatch,reduced,enable}:{
  status:VoiceStatus;action:{key:DeskAction}|null;dispatch:(key:DeskAction)=>void;reduced:boolean;enable:()=>void
}){
  const video=useRef<HTMLVideoElement>(null),overlay=useRef<HTMLCanvasElement>(null)
  const pose=useRef(homePose())
  const [paused,setPaused]=useState(false)
  const [wireframe,setWireframe]=useState(false)
  const [scan,setScan]=useState(0)
  const [handCount,setHandCount]=useState(0)
  const [model,setModel]=useState(0),[menu,setMenu]=useState(false)
  const [tracking,setTracking]=useState('Starting camera'),[gesture,setGesture]=useState('Show your hands')
  const [now,setNow]=useState(new Date())
  const [scale,setScale]=useState(100)
  const [attempt,setAttempt]=useState(0)
  const run=useRef(dispatch)
  run.current=dispatch
  useEffect(()=>{
    const tick=setInterval(()=>setNow(new Date()),1000)
    return ()=>clearInterval(tick)
  },[])
  useEffect(()=>{
    if (!action) return
    const p=pose.current
    switch(action.key){
      case 'next': case 'previous': setModel(n=>(n+(action.key==='next'?1:models.length-1))%models.length);break
      case 'bigger': case 'smaller': p.size=clamp(p.size*(action.key==='bigger'?1.2:1/1.2),.45,1.85);break
      case 'left': case 'right': p.angle+=(action.key==='left'?-1:1)*Math.PI/4;break
      case 'reset': Object.assign(p,homePose());setWireframe(false);setPaused(false);break
      case 'spin': setPaused(false);break
      case 'freeze': setPaused(true);break
      case 'grid': setWireframe(true);break
      case 'solid': setWireframe(false);break
      case 'scan': setScan(value=>value+1);break
      case 'menu': setMenu(true);break
      case 'collapse': setMenu(false);break
    }
    setScale(Math.round(p.size*100))
  },[action])
  useEffect(()=>{
    const feed=video.current!,canvas=overlay.current!,ctx=canvas.getContext('2d')!
    let done=false,stream:MediaStream|undefined,tracker:HandLandmarker|undefined,frame=0,last=-100
    let fingers:Finger[]=[],pressing=false
    const grip=new Grip()
    let pointed:HTMLElement|null=null
    function release(){
      pointed?.classList.remove('pointed')
      cancelAnimationFrame(frame)
      stream?.getTracks().forEach(t=>{t.onended=null;t.stop()})
      tracker?.close()
      tracker=undefined
      ctx.clearRect(0,0,canvas.width,canvas.height)
    }
    function draw(time:number){
      if(done || !tracker) return
      frame=requestAnimationFrame(draw)
      if(time-last<53 || feed.readyState<2) return
      last=time
      const w=canvas.clientWidth,h=canvas.clientHeight
      if(!w || !h)return
      if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h}
      ctx.clearRect(0,0,w,h)
      let hands
      try { hands=tracker.detectForVideo(feed,time).landmarks }
      catch { release();setTracking('Tracking paused');return }
      setHandCount(hands.length)
      const previous=fingers
      fingers=hands.map(hand=>{
        const points=hand.map(p=>project(p,w,h,feed.videoWidth,feed.videoHeight))
        const tip=fingertip(points,previous.some(p=>p.pinched&&distance(p,points[8])<120))
        ctx.strokeStyle=tip.pinched?'#ffc77a':'#7ef9ff'
        ctx.lineWidth=1.5
        ctx.beginPath()
        for(const chain of joints){
          chain.forEach((i,j)=>j?ctx.lineTo(points[i].x,points[i].y):ctx.moveTo(points[i].x,points[i].y))
        }
        ctx.stroke()
        ctx.fillStyle=ctx.strokeStyle
        for(const p of points){ctx.beginPath();ctx.arc(p.x,p.y,2.8,0,Math.PI*2);ctx.fill()}
        ctx.beginPath();ctx.arc(tip.x,tip.y,tip.pinched?10:16,0,Math.PI*2);ctx.stroke()
        return tip
      })
      const held=fingers.filter(p=>p.pinched)
      if(!held.length)pressing=false
      const cursor=held[0]??fingers[0]
      const target=cursor ? document.elementFromPoint(cursor.x,cursor.y)?.closest<HTMLElement>('[data-gesture]')??null : null
      if(target!==pointed){
        pointed?.classList.remove('pointed')
        pointed=target
        pointed?.classList.add('pointed')
      }
      if(held.length===1 && !previous.some(p=>p.pinched)){
        const key=pointed?.dataset.gesture
        if(key){pressing=true;run.current(key as DeskAction)}
      }
      grip.update(pose.current,pressing?[]:fingers,w,h)
      if(held.length && !pressing){
        ctx.save()
        ctx.strokeStyle='#ffd18c'
        ctx.setLineDash([5,7])
        ctx.lineDashOffset=-time/32
        for(const tip of held){
          ctx.beginPath()
          ctx.moveTo(tip.x,tip.y)
          ctx.lineTo(pose.current.x*w,pose.current.y*h)
          ctx.stroke()
        }
        ctx.restore()
      }
      setScale(Math.round(pose.current.size*100))
      setGesture(pressing?'Selected':held.length===2?'Scale + rotate':held.length?'Moving model':fingers.length?'Point + pinch':'Show your hands')
    }
    async function start(){
      setTracking('Starting camera')
      try {
        const camera=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:'user'},audio:false})
        if(done){camera.getTracks().forEach(t=>t.stop());return}
        stream=camera
        feed.srcObject=camera
        camera.getVideoTracks()[0].onended=()=>{release();setTracking('Camera disconnected')}
        await feed.play()
        if(done)return
        setTracking('Loading tracker')
        const {FilesetResolver,HandLandmarker}=await import('@mediapipe/tasks-vision')
        const base='/local-media/hands'
        const files=await FilesetResolver.forVisionTasks(base)
        if(done)return
        const detector=await HandLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:base+'/hand_landmarker.task'},runningMode:'VIDEO',numHands:2})
        if(done || !camera.active){detector.close();return}
        tracker=detector
        setTracking('Tracking ready')
        frame=requestAnimationFrame(draw)
      } catch(e){
        release()
        if(!done){console.warn(String(e));setTracking(stream?'Tracking unavailable':'Camera unavailable')}
      }
    }
    void start()
    return ()=>{done=true;release();feed.srcObject=null}
  },[attempt])
  return <section className="halo" aria-label="Halo Desk">
    <video muted playsInline ref={video}/>
    <div className="hud-grid"/>
    <div className="horizon" aria-hidden="true"/>
    <div className="target-dial" aria-hidden="true"><i/><i/><i/></div>
    <div className="scan-sheet" key={scan+':'+model} aria-hidden="true"/>
    <div className="halo-scene"><Canvas camera={{position:[0,0,6],fov:38}} dpr={[1,1.5]} gl={{alpha:true}}>
      <ambientLight intensity={1.4}/><directionalLight position={[4,3,4]} intensity={3.8}/>
      <pointLight position={[-2,1,2]} color="#52deff" intensity={16}/>
      <Sculpture key={model} id={model} pose={pose.current} reduced={reduced||paused} wireframe={wireframe}/>
    </Canvas></div>
    <header><Orbit/><b>HALO DESK</b><span className="halo-track">{tracking}</span>
      {/unavailable|paused|disconnected/.test(tracking)&&<button onClick={()=>setAttempt(n=>n+1)}>Retry camera</button>}
      <button data-gesture="guide" onClick={()=>dispatch('guide')}>Commands</button>
      <button data-gesture="normal" onClick={()=>dispatch('normal')}><CameraOff/> Normal mode</button>
    </header>
    <aside className="halo-clock">
      <small>LOCAL TIME</small><strong>{now.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}</strong>
      <span>{now.toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'})}</span>
      <div className="ticks"/>
      <div className="hand-state"><Hand/> {handCount} / 2 hands</div>
      <span>{gesture}</span>
    </aside>
    <aside className="halo-model">
      <small>MODEL　0{model+1} / 03</small><h2>{models[model]}</h2>
      <span>Scale　{scale}%</span><progress value={scale} max="185"/>
      <div className="model-tools">
        <button data-gesture={paused?'spin':'freeze'} onClick={()=>dispatch(paused?'spin':'freeze')}>{paused?<Play/>:<Pause/>}{paused?'Spin':'Freeze'}</button>
        <button data-gesture={wireframe?'solid':'grid'} onClick={()=>dispatch(wireframe?'solid':'grid')}><Layers/>{wireframe?'Solid':'Wire'}</button>
      </div>
      <button className="scan-trigger" data-gesture="scan" onClick={()=>dispatch('scan')}><Scan/>Scan model</button>
    </aside>
    {menu && <div className="halo-wheel">{dock.map(([key,Icon],i)=>
      <button key={key} title={deskCommands[key][0]} data-gesture={key} onClick={()=>dispatch(key)}
        style={{left:50+44*Math.sin(i*Math.PI*2/7)+'%',top:50-44*Math.cos(i*Math.PI*2/7)+'%'}}><Icon/></button>)}</div>}
    <footer>
      <div className="halo-feedback" role="status">
        {!status.mic && <button onClick={enable}><Mic/> Enable mic</button>}
        <AudioLines/>
        <div className="voice-ribbon" aria-hidden="true">{Array.from({length:24},(_,i)=><i key={i} style={{height:4+Math.abs(Math.sin(i*8.81))*20+'px',animationDelay:-i*.11+'s'}}/>)}</div>
        <b>{status.speaker}　/　{status.stage}</b>
        <span>{status.error || (status.stage==='standby'?'Say “Jarvis, wake up”':status.reply || status.heard || 'Say “Next model” or “Show menu”')}</span>
      </div>
      <nav>{[...dock,[menu?'collapse':'menu',LayoutGrid] as const].map(([key,Icon])=>
        <button key={key} data-gesture={key} onClick={()=>dispatch(key)}><Icon/>{deskCommands[key][0]}</button>)}</nav>
      <small>Pinch to move　 •　 Two hands to resize and turn</small>
    </footer>
    <canvas className="hand-lines" ref={overlay}/>
  </section>
}
