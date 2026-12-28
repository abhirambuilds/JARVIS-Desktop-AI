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
  turnRight:'rotate right',resetPart:'reset model',printPreview:'preview print',simulate:'start simulation',cancelPrint:'cancel print'}

export function usePanels(action:{key:DeskAction}|null,cam:boolean,apply:(p:Pose)=>void,dispatch:(key:DeskAction)=>void){
  const data=useRef(initialPanels())
  const drag=useRef(new PanelGrab())
  const targets=useRef<Partial<Record<Panel,HTMLDivElement|null>>>({})
  const listeners=useRef(new Set<Listener>())
  const subscribe=useCallback((fn:Listener)=>{listeners.current.add(fn);return ()=>{listeners.current.delete(fn)}},[])
  const [selected,select]=useState<Panel>('entity')
  const [study,setStudy]=useState(false),[model,setModel]=useState(false),[train,setTrain]=useState(false)
  const [command,setCommand]=useState<ModelProps['command']>(null)
  const [paused,pause]=useState(false),[side,setSide]=useState<Side>('right')
  const [menu,setMenu]=useState(false),[hint,notify]=useState('')
  const learned=useRef<ReturnType<typeof loadPhase08State>|null>(null)
  const gate=useRef(new GestureGate())
  useEffect(()=>{
    gate.current.reset()
    learned.current=cam&&!train?loadPhase08State():null
  },[cam,train])
  const reach=useRef(1)
  const calibration=useRef<{until:number;xs:number[]}|null>(null)
  const [,render]=useState(0)
  const redraw=()=>{apply(data.current.entity);render(v=>v+1)}
  function cancel(){
    if(drag.current.active){drag.current.cancel(data.current);redraw()}
    else drag.current.cancel(data.current)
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
      if(key==='resetPart'&&!data.current.model.locked){data.current.model.angle=0;data.current.model.size=1}
      setModel(true);select('model')
      if(parts[key])setCommand({text:parts[key]!,id:performance.now()})
    }
    else if(key==='clearPanels'){setStudy(false);setTrain(false);setModel(false);select('entity');setCommand(null)}
    else if(key==='pauseHands'||key==='resumeHands')pause(key==='pauseHands')
    else if(key==='rightHand'||key==='leftHand'){setSide(key==='rightHand'?'right':'left');reach.current=1}
    else if(key==='calibrate'){
      if(!cam){notify('Say “Activate cam” first');return}
      calibration.current={until:performance.now()+4000,xs:[]}
      notify('Sweep your index finger left to right for four seconds')
    }else if(key==='lock'||key==='unlock')p.locked=key==='lock'
    else if(key==='resetLayout'){data.current=initialPanels();if(!cam)data.current.entity.size=1;select('entity')}
    else if(['center','snapLeft','snapRight'].includes(key))snap(p,key==='center'?.5:key==='snapLeft'?.23:.77)
    else return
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
      if(now>=c.until){
        const span=Math.max(...c.xs)-Math.min(...c.xs)
        if(c.xs.length>=15 && span>.25){
          reach.current=Math.min(1.85,Math.max(1,.9/span))
          notify('Reach calibrated · '+reach.current.toFixed(2)+'×')
        }else notify('Too little movement · Try calibrating again')
        calibration.current=null
      }
      return true
    }
    if(paused||train||menu){cancel();return true}
    const g=drag.current
    const finger=fingers[0]
    let hit:Panel|null=overDock?null:'entity'
    if(finger){
      for(const name of ['study','model'] as const){
        const r=targets.current[name]?.getBoundingClientRect()
        if(r && finger.x>=r.left && finger.x<=r.right && finger.y>=r.top && finger.y<=r.bottom)hit=name
      }
    }
    const previous=g.active
    g.update(data.current,hit,fingers,width,height,now)
    if(g.active && g.active!==selected)select(g.active)
    if(previous||g.active)redraw()
    return Boolean(previous||g.active)
  }
  const place=(key:Panel)=>{
    const p=data.current[key]
    const x=key==='model'?Math.max(.34,Math.min(.66,p.x)):p.x
    const y=key==='model'?Math.max(.4,Math.min(.51,p.y)):p.y
    return {left:x*100+'%',top:y*100+'%',transform:'translate(-50%,-50%) scale('+(key==='model'?1:p.size)+')',zIndex:key===selected?4:3}
  }
  const controls=(key:Panel)=><div className="panel-label">
    <b>{key==='model'?'Parts library':'Study notes'}</b>
    <button title="Lock or unlock" onClick={()=>{data.current[key].locked=!data.current[key].locked;redraw()}}>
      {data.current[key].locked?<Lock/>:<Unlock/>}</button>
    <button title="Close" onClick={()=>{if(key==='model'){setModel(false);setCommand(null)}else setStudy(false);select('entity')}}><X/></button>
  </div>
  const panels=<>
    <div className="panel-switch">
      <button aria-label="Workspace controls" aria-expanded={menu} onClick={()=>setMenu(!menu)}><SlidersHorizontal/> Workspace</button>
      <small>{paused?'Hands paused':selected} {data.current[selected].locked?'· locked':''}</small>
      {menu&&<div className="panel-menu">{(['studyPanel','corePanel','trainer','modelPanel','calibrate',side==='right'?'leftHand':'rightHand',
        'snapLeft','center','snapRight',data.current[selected].locked?'unlock':'lock',paused?'resumeHands':'pauseHands','resetLayout','clearPanels'] as DeskAction[])
        .map(k=><button key={k} onClick={()=>handle(k)}>{deskCommands[k][0]}</button>)}
        <button onClick={()=>dispatch('screen')}>Study screen</button>
      </div>}
    </div>
    {hint&&<output className="panel-feedback">{hint}</output>}
    {study&&<div ref={el=>{targets.current.study=el}} style={place('study')} className="float-panel" data-panel="study" onPointerDown={()=>select('study')}>
      {controls('study')}
      <textarea aria-label="Study notes" placeholder="Write an equation or keep a question here…" />
      <button onClick={()=>dispatch('screen')}>Select a problem on screen</button>
    </div>}
    {model&&<div ref={el=>{targets.current.model=el}} style={place('model')} className="float-panel parts" data-panel="model" onPointerDown={()=>select('model')}>
      {controls('model')}
      <Suspense fallback="Loading parts…"><Model command={command} angle={data.current.model.angle} scale={data.current.model.size} onClose={()=>{setModel(false);setCommand(null);select('entity')}}/></Suspense>
    </div>}
    {train&&<Suspense fallback="Loading trainer…"><Trainer subscribe={subscribe} onGesture={a=>{if(a==='pause')pause(true);else setMenu(true)}} onClose={()=>setTrain(false)}/></Suspense>}
  </>
  const current=useRef({frame,sample,cancel,side,map:(p:Finger,w:number,h:number)=>({...aim(p,side,reach.current,w,h),pinched:p.pinched})})
  current.current={frame,sample,cancel,side,map:(p,w,h)=>({...aim(p,side,reach.current,w,h),pinched:p.pinched})}
  return {current,panels}
}
