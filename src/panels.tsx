import type {OrbitPort} from './orbit-gesture'
import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react'
import {Lock,Unlock,SlidersHorizontal,X} from 'lucide-react'
import {deskCommands,type DeskAction} from './desk-commands'
import {aim,PanelGrab,initialPanels,snap,type Panel,type Side} from './workspace'
import type {Finger,Pose} from './hand-control'
import {loadPhase08State} from './phase08/storage'
import {extractFeatures,pickPrimaryHand} from './phase08/features'
import {GestureGate,predictSoftmax} from './phase08/classifier'
import './panels.css'

type Marks={x:number;y:number;z:number}[][]
type Listener=(hands:Marks,now:number)=>void
type ModelProps={command:{text:string;id:number}|null;angle:number;scale:number;onClose:()=>void}
const Trainer=lazy(()=>import('./phase08/Trainer').then(m=>({default:m.Trainer})))
const Model=lazy(()=>import('./phase09/ModelDesk').then(m=>({default:m.ModelDesk})))
const parts:Partial<Record<DeskAction,string>>={samplePart:'sample part',nextPart:'next part',turnLeft:'rotate left',
  previousPart:deskCommands.previousPart[0],
  meshView:deskCommands.meshView[0],
  solidView:deskCommands.solidView[0],
  spinPart:deskCommands.spinPart[0],
  stopSpin:deskCommands.stopSpin[0],
  tiltPart:deskCommands.tiltPart[0],
  rollPart:deskCommands.rollPart[0],
  closerPart:deskCommands.closerPart[0],
  fartherPart:deskCommands.fartherPart[0],
  fineLayers:deskCommands.fineLayers[0],
  normalLayers:deskCommands.normalLayers[0],
  draftLayers:deskCommands.draftLayers[0],
  lightFill:deskCommands.lightFill[0],
  normalFill:deskCommands.normalFill[0],
  strongFill:deskCommands.strongFill[0],
  solidFill:deskCommands.solidFill[0],
  turnRight:'rotate right',resetPart:'reset model',printPreview:'preview print',simulate:'start simulation',cancelPrint:'cancel print'}

const SNAP_LANES:[number,string][]=[[.23,'Left'],[.5,'Center'],[.77,'Right']]
const SNAP_Y=.44
const SNAP_TOL=.045
const panelName=(p:Panel)=>p==='model'?'Parts library':p==='study'?'Study notes':'Core'

export function usePanels(action:{key:DeskAction}|null,cam:boolean,apply:(p:Pose)=>void,dispatch:(key:DeskAction)=>void,handState:'off'|'loading'|'ready'|'unavailable'='ready'){
  const data=useRef(initialPanels())
  const drag=useRef(new PanelGrab())
  const grabMeta=useRef<{lastAt:number;participants:number;pinchedCount:number;panel?:Panel}>({lastAt:0,participants:0,pinchedCount:0})
  const targets=useRef<Partial<Record<Panel,HTMLDivElement|null>>>({})
  const listeners=useRef(new Set<Listener>())
  const subscribe=useCallback((fn:Listener)=>{listeners.current.add(fn);return ()=>{listeners.current.delete(fn)}},[])
  const [selected,select]=useState<Panel>('entity')
  const [study,setStudy]=useState(false),[model,setModel]=useState(false),[train,setTrain]=useState(false)
  const orbit=useRef<OrbitPort['current']>(null)
  const [command,setCommand]=useState<ModelProps['command']>(null)
  const [paused,pause]=useState(false),[side,setSide]=useState<Side>('right')
  const [menu,setMenu]=useState(false),[hint,notify]=useState('')
  const [practice,setPractice]=useState(false)
  const [stats,setStats]=useState({attempts:0,snapped:0,rollbacks:0})
  const [dragging,setDragging]=useState<{panel:Panel;nearX:number|null;nearY:boolean}|null>(null)
  const learned=useRef<ReturnType<typeof loadPhase08State>|null>(null)
  const gate=useRef(new GestureGate())
  useEffect(()=>{
    gate.current.reset()
    learned.current=cam&&!train?loadPhase08State():null
  },[cam,train])
  const reach=useRef(1)
  const calibration=useRef<{started:number;until:number;xs:number[];lastNoteAt:number}|null>(null)
  const [,render]=useState(0)
  const redraw=()=>{apply(data.current.entity);render(v=>v+1)}
  function syncDrag(panel?:Panel){
    if(!panel){setDragging(prev=>prev?null:prev);return}
    const p=data.current[panel]
    let nearX:number|null=null
    for(const [lane] of SNAP_LANES){
      if(Math.abs(lane-p.x)<SNAP_TOL){nearX=lane;break}
    }
    const nearY=Math.abs(p.y-SNAP_Y)<SNAP_TOL
    setDragging({panel,nearX,nearY})
  }
  function cancel(reason?:string){
    const was=drag.current.active
    if(was){
      drag.current.cancel(data.current)
      grabMeta.current={lastAt:0,participants:0,pinchedCount:0}
      syncDrag(undefined)
      if(reason)notify(`Grab cancelled · ${panelName(was)} restored (${reason})`)
      redraw()
    }else{
      drag.current.cancel(data.current)
      grabMeta.current={lastAt:0,participants:0,pinchedCount:0}
      syncDrag(undefined)
    }
  }
  function handle(key:DeskAction){
    cancel()
    setMenu(false)
    const p=data.current[selected]
    if(key==='studyPanel'){setStudy(true);select('study')}
    else if(key==='corePanel')select('entity')
    else if(key==='trainer'){setTrain(true);notify(cam?'Training mode':'Say “Activate cam” for samples')}
    else if(key==='modelPanel'||parts[key]){
      if(!model){data.current.model.x=study?.66:.5;setTrain(false)}
      if(key==='resetPart'){
        if(data.current.model.locked){
          notify('Parts library is locked · Say “Unlock panel” to reset pose')
          return
        }
        else{data.current.model.angle=0;data.current.model.size=1}
      }
      setModel(true);select('model')
      if(parts[key])setCommand({text:parts[key]!,id:performance.now()})
    }
    else if(key==='clearPanels'){setStudy(false);setTrain(false);setModel(false);select('entity');setCommand(null)}
    else if(key==='pauseHands'||key==='resumeHands')pause(key==='pauseHands')
    else if(key==='rightHand'||key==='leftHand'){calibration.current=null;setSide(key==='rightHand'?'right':'left');reach.current=1;notify(`Tracking ${key==='rightHand'?'right':'left'} hand`)}
    else if(key==='practice'){
      if(!practice){setStudy(true);select('study');pause(false)}
      setPractice(!practice)
      notify(practice?'Practice hidden':cam?'Pinch and drag Study notes':'Say “Activate cam” to practice')
    }
    else if(key==='calibrate'){
      if(!cam){notify('Say “Activate cam” first');return}
      if(handState==='loading'){notify('Hand tracker is still loading · Try again in a moment');return}
      if(handState==='unavailable'){notify('Hand tracking unavailable · Check camera permissions or local MediaPipe files');return}
      const now=performance.now()
      calibration.current={started:now,until:now+4000,xs:[],lastNoteAt:0}
      notify('Sweep your index finger left to right · 0/15 samples')
    }else if(key==='lock'||key==='unlock'){
      p.locked=key==='lock'
      notify(`${panelName(selected)} ${p.locked?'locked':'unlocked'}`)
    }else if(key==='resetLayout'){data.current=initialPanels();if(!cam)data.current.entity.size=1;select('entity');notify('Layout reset')}
    else if(['center','snapLeft','snapRight'].includes(key)){
      if(p.locked){notify(`${panelName(selected)} is locked · Unlock to move`);return}
      const x=key==='center'?.5:key==='snapLeft'?.23:.77
      snap(p,x)
      const label=key==='center'?'center':key==='snapLeft'?'left':'right'
      notify(`Snapped ${panelName(selected)} to ${label}`)
    }else return
    redraw()
  }
  useEffect(()=>{if(action)handle(action.key)},[action])
  useEffect(()=>{
    cancel()
    calibration.current=null
    data.current.entity={...initialPanels().entity,size:cam?.52:1,locked:false}
    redraw()
  },[cam])
  useEffect(()=>{if(hint){const id=setTimeout(()=>notify(''),5200);return ()=>clearTimeout(id)}},[hint])
  function sample(hands:Marks,now:number){
    if(train){for(const listener of listeners.current)listener(hands,now);return}
    const profile=learned.current
    if(!profile?.useLearned||!profile.model||paused||drag.current.active)return
    const hand=pickPrimaryHand(hands)
    const features=hand?extractFeatures(hand):null
    const prediction=features?predictSoftmax(profile.model,features):null
    const {emit}=gate.current.step(prediction,now)
    if(emit==='tools')setMenu(true)
    if(emit==='pause'){pause(true);notify('Gestures paused · Say “Resume gestures”')}
  }
  function frame(fingers:Finger[],width:number,height:number,now:number,overDock:boolean){
    const c=calibration.current
    if(c){
      if(fingers.length)c.xs.push(fingers[0].x/width)
      if(now-c.lastNoteAt>=260){
        c.lastNoteAt=now
        const secs=Math.max(0,(c.until-now)/1000).toFixed(1)
        const span=c.xs.length>=2?Math.round((Math.max(...c.xs)-Math.min(...c.xs))*100):0
        notify(`Calibrating reach… ${c.xs.length}/15 samples · ${span}% sweep · ${secs}s left`)
      }
      if(now>=c.until){
        const span=c.xs.length>=2?Math.max(...c.xs)-Math.min(...c.xs):0
        if(c.xs.length>=15 && span>.25){
          reach.current=Math.min(1.85,Math.max(1,.9/span))
          notify('Reach calibrated · '+reach.current.toFixed(2)+'×')
        }else if(c.xs.length===0){
          notify('No hand detected during calibration · Hold your index finger in view and try again')
        }else notify(`Too little sweep (${Math.round(span*100)}%, ${c.xs.length} samples) · Try calibrating again`)
        calibration.current=null
      }
      return true
    }
    if(paused||train||menu){cancel(paused?'hands paused':undefined);return true}
    const g=drag.current
    const finger=fingers[0]
    let hit:Panel|null=overDock?null:'entity'
    if(finger && !overDock){
      const order:Panel[]=selected==='study'?['study','model']:['model','study']
      for(const name of order){
        const r=targets.current[name]?.getBoundingClientRect()
        if(r && finger.x>=r.left && finger.x<=r.right && finger.y>=r.top && finger.y<=r.bottom){
          hit=name
          break
        }
      }
    }
    const previous=g.active
    const prevAt=grabMeta.current.lastAt
    const prevParticipants=grabMeta.current.participants
    const pinched=fingers.filter(f=>f.pinched)
    g.update(data.current,hit,fingers,width,height,now)
    if(g.active){
      const nextParticipants=!previous || pinched.length!==grabMeta.current.pinchedCount?fingers.length:prevParticipants
      grabMeta.current={lastAt:now,participants:nextParticipants,pinchedCount:pinched.length,panel:g.active}
      if(g.active!==selected)select(g.active)
      syncDrag(g.active)
    }else{
      syncDrag(undefined)
      if(previous){
        const gap=prevAt>0 && now-prevAt>280
        const lostHand=!fingers.length || fingers.length<prevParticipants
        const cleanRelease=!gap && !lostHand && pinched.length===0
        if(cleanRelease){
          const p=data.current[previous]
          const lane=SNAP_LANES.find(([x])=>Math.abs(x-p.x)<.005)?.[1]
          const onMid=Math.abs(p.y-SNAP_Y)<.005
          if(practice)setStats(s=>({attempts:s.attempts+1,snapped:s.snapped+(lane||onMid?1:0),rollbacks:s.rollbacks}))
          if(lane)notify(`Snapped ${panelName(previous)} to ${lane.toLowerCase()}${onMid?' · midline':''}`)
          else if(onMid)notify(`Snapped ${panelName(previous)} to midline`)
          else notify(`Placed ${panelName(previous)}`)
        }else{
          const reason=gap?'frame gap':lostHand?'hand lost':'hands too close'
          if(practice)setStats(s=>({attempts:s.attempts+1,snapped:s.snapped,rollbacks:s.rollbacks+1}))
          notify(`Grab lost · ${panelName(previous)} restored (${reason})`)
        }
        grabMeta.current={lastAt:0,participants:0,pinchedCount:0}
      }else if(fingers.length){
        grabMeta.current={lastAt:now,participants:fingers.length,pinchedCount:pinched.length}
      }
    }
    if(previous||g.active)redraw()
    return Boolean(previous||g.active)
  }
  const place=(key:Panel)=>{
    const p=data.current[key]
    const bothOpen=study&&model
    const x=key==='model'?Math.max(bothOpen?.48:.34,Math.min(.66,p.x)):bothOpen&&key==='study'?Math.min(.24,p.x):p.x
    const y=key==='model'?Math.max(.4,Math.min(.51,p.y)):p.y
    return {left:x*100+'%',top:y*100+'%',transform:'translate(-50%,-50%) scale('+(key==='model'?1:p.size)+')',zIndex:key===selected?5:3}
  }
  const controls=(key:Panel)=>{
    const locked=data.current[key].locked
    return <div className="panel-label">
      <b>{panelName(key)}</b>
      {locked&&<span className="lock-pill" aria-label="Locked">Locked</span>}
      <button title={locked?'Unlock panel':'Lock panel'} aria-label={locked?'Unlock panel':'Lock panel'} aria-pressed={locked}
        className={locked?'lock-btn is-locked':'lock-btn'}
        onClick={()=>{data.current[key].locked=!data.current[key].locked;notify(`${panelName(key)} ${data.current[key].locked?'locked':'unlocked'}`);redraw()}}>
        {locked?<Lock/>:<Unlock/>}</button>
      <button title="Close" aria-label={`Close ${panelName(key)}`} onClick={()=>{if(key==='model'){setModel(false);setCommand(null)}else setStudy(false);select('entity')}}><X/></button>
    </div>
  }
  const activeLane=dragging?.nearX!==null && dragging?.nearX!==undefined?SNAP_LANES.find(([x])=>x===dragging.nearX)?.[1]:null
  const panels=<>
    {dragging&&<div className="snap-guides panel-dragging" aria-hidden="true">
      {SNAP_LANES.map(([x,label])=><div key={label} className={dragging.nearX===x?'snap-line is-active':'snap-line'} style={{left:x*100+'%'}}><span>{label}</span></div>)}
      <div className={dragging.nearY?'snap-line is-horizontal is-active':'snap-line is-horizontal'} style={{top:SNAP_Y*100+'%'}}><span>Midline</span></div>
      <div className="snap-readout">Moving {panelName(dragging.panel)}{activeLane?` · Snap ${activeLane}`:''}{dragging.nearY?' · Snap midline':''}</div>
    </div>}
    <div className="panel-switch">
      <button aria-label="Workspace controls" aria-expanded={menu} onClick={()=>setMenu(!menu)}><SlidersHorizontal/> Workspace</button>
      <small className={data.current[selected].locked?'is-locked':undefined}>
        {paused?'Hands paused':panelName(selected)}{data.current[selected].locked?' · Locked':''}
      </small>
      {study&&model&&<div className="panel-pair-tabs" role="tablist" aria-label="Open workspace panels">
        <button role="tab" aria-selected={selected==='study'} className={selected==='study'?'is-active':undefined} onClick={()=>select('study')}>Study notes</button>
        <button role="tab" aria-selected={selected==='model'} className={selected==='model'?'is-active':undefined} onClick={()=>select('model')}>Parts library</button>
      </div>}
      {menu&&<div className="panel-menu">{(['studyPanel','corePanel','trainer','modelPanel','calibrate',side==='right'?'leftHand':'rightHand',
        'snapLeft','center','snapRight',data.current[selected].locked?'unlock':'lock',paused?'resumeHands':'pauseHands','resetLayout','clearPanels'] as DeskAction[])
        .map(k=><button key={k} disabled={data.current[selected].locked&&['snapLeft','center','snapRight'].includes(k)} onClick={()=>handle(k)}>{deskCommands[k][0]}</button>)}
        <button onClick={()=>dispatch('screen')}>Study screen</button>
        <button onClick={()=>handle('practice')}>{practice?'Hide practice':'Gesture practice'}</button>
      </div>}
    </div>
    {practice&&<aside className="gesture-practice" role="region" aria-label="Gesture practice">
      <div className="panel-label"><b>Gesture practice</b><button title="Reset counts" onClick={()=>setStats({attempts:0,snapped:0,rollbacks:0})}>Reset</button><button title="Close practice" onClick={()=>setPractice(false)}><X/></button></div>
      <p>1. Open hand over Study notes · 2. Pinch to grab · 3. Release near a dashed lane or drop out of view to test rollback.</p>
      <div className="practice-stats">
        <span>Drops <strong>{stats.attempts}</strong></span>
        <span>Snapped <strong>{stats.snapped}</strong></span>
        <span>Rolled back <strong>{stats.rollbacks}</strong></span>
      </div>
      <small>Hand: {side} · Reach: {reach.current.toFixed(2)}× · Tracker: {cam?handState:'camera off'}. Gestures never approve external actions.</small>
    </aside>}
    {hint&&<output className="panel-feedback" role="status">{hint}</output>}
    {study&&<div ref={el=>{targets.current.study=el}} style={place('study')}
      className={`float-panel${data.current.study.locked?' is-locked':''}${selected==='study'?' is-selected':''}`}
      data-panel="study" data-locked={data.current.study.locked?'true':'false'} onPointerDown={()=>select('study')}>
      {controls('study')}
      <textarea aria-label="Study notes" placeholder="Write an equation or keep a question here…" />
      <button onClick={()=>dispatch('screen')}>Select a problem on screen</button>
    </div>}
    {model&&<div ref={el=>{targets.current.model=el}} style={place('model')}
      className={`float-panel parts${data.current.model.locked?' is-locked':''}${selected==='model'?' is-selected':''}`}
      data-panel="model" data-locked={data.current.model.locked?'true':'false'} onPointerDown={()=>select('model')}>
      {controls('model')}
      <Suspense fallback="Loading parts…"><Model orbit={orbit} command={command} angle={data.current.model.angle} scale={data.current.model.size} onClose={()=>{setModel(false);setCommand(null);select('entity')}}/></Suspense>
    </div>}
    {train&&<Suspense fallback="Loading trainer…"><Trainer subscribe={subscribe} onGesture={a=>{if(a==='pause')pause(true);else setMenu(true)}} onClose={()=>setTrain(false)}/></Suspense>}
  </>
  const protectedInput=()=>Boolean(train||menu||paused||calibration.current||drag.current.active)
  const current=useRef({orbit,frame,sample,cancel,side,protectedInput,handle,map:(p:Finger,w:number,h:number)=>({...aim(p,side,reach.current,w,h),pinched:p.pinched})})
  current.current={orbit,frame,sample,cancel,side,protectedInput,handle,map:(p,w,h)=>({...aim(p,side,reach.current,w,h),pinched:p.pinched})}
  return {current,panels}
}
