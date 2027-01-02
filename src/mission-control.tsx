import {useEffect,useRef,useState} from 'react'
import {Activity,Check,ChevronRight,Clock3,Pause,Play,Plus,Radio,Square,X} from 'lucide-react'
import {duration,FocusClock,percentile,type Mission} from './mission'
import type {VoiceController,VoiceStatus} from './voice'
import './mission.css'
import {PersonalTools,elapsed,type PersonalAction} from './personal-tools'

type Vitals={cpu:number;ram:number;battery:number|null;plugged:boolean|null}
type Task={title:string;done:boolean}

async function readVitals():Promise<Vitals>{
  const res=await fetch('/voice/vitals',{method:'POST',headers:{Authorization:'Bearer '+location.hash.slice(1)},signal:AbortSignal.timeout(3000)})
  if(!res.ok)throw Error()
  return res.json()
}

function Trace({title,values}:{title:string;values:number[]}){
  const max=Math.max(...values,3000)
  return <section className="mc-trace"><label>{title}</label><strong>{percentile(values,.5)}</strong>
    <div>{Array.from({length:16},(_,i)=>values[values.length-16+i]).map((ms,i)=>
      <i key={i} title={ms==null?'':ms+' ms'} style={{height:ms==null?2:Math.max(3,ms*38/max),opacity:ms==null?.16:1}}/>)}</div>
    <small>Median · {values.length} samples　 P95 {percentile(values,.95)}</small></section>
}

export function useMission(status:VoiceStatus,voice:{current:VoiceController|null},show:()=>void){
  const [open,setOpen]=useState(false)
  const [vitals,setVitals]=useState<Vitals|null>(null)
  const [tasks,setTasks]=useState<Task[]>([])
  const [draft,setDraft]=useState('')
  const [note,setNote]=useState('Say “Start a study session”')
  const [plan,setPlan]=useState<string[]>([])
  const [times,setTimes]=useState<number[]>([]),[audio,setAudio]=useState<number[]>([])
  const [now,setNow]=useState(Date.now)
  const clock=useRef(new FocusClock()).current
  const personal=useRef(new PersonalTools()).current
  const [revision,refresh]=useState(0)
  function runTool(action:PersonalAction){
    const result=personal.run(action,Date.now())
    setNote(result);setNow(Date.now());refresh(v=>v+1)
    return result
  }
  useEffect(()=>{
    if(!personal.reminders.length&&!(open&&personal.running))return
    const tick=window.setInterval(()=>{
      const at=Date.now()
      const due=personal.due(at).filter(r=>!r.announced)
      if(open||due.length)setNow(at)
      const v=voice.current
      if(!due.length||!v||v.status.pendingApproval)return
      if(v.status.stage==='listening'&&v.status.output&&document.hasFocus()){
        // Never dictate a private label automatically.
        v.speakPublic('A reminder is due. Check Mission Control.')
      }else if(v.status.mic&&['processing','speaking'].includes(v.status.stage))return
      for(const item of due)item.announced=true
      setNote('Reminder due. Check your list.')
    },500)
    return ()=>clearInterval(tick)
  },[revision,open,personal,voice])
  const left=clock.left(now)
  const [active,setActive]=useState(false)
  useEffect(()=>{const ms=status.latency;if(ms!=null)setTimes(prev=>[...prev.slice(-19),ms])},[status.latency])
  useEffect(()=>{const ms=status.audioLatency;if(ms!=null)setAudio(prev=>[...prev.slice(-19),ms])},[status.audioLatency])
  useEffect(()=>{
    if(!active)return
    const tick=window.setInterval(()=>{
      const time=Date.now()
      if(clock.expire(time)){
        setActive(false)
        setNote('Time is up. Review your checklist or take a break.')
        const v=voice.current
        if(v?.status.mic&&v.status.output&&!v.status.pendingApproval&&v.status.stage==='listening')v.speakPublic('Time is up.')
      }
      setNow(time)
    },500)
    return ()=>clearInterval(tick)
  },[active])
  useEffect(()=>{
    if(!open)return
    let disposed=false
    function update(){void readVitals().then(v=>{if(!disposed)setVitals(v)}).catch(()=>{if(!disposed)setVitals(null)})}
    function escape(e:KeyboardEvent){if(e.key==='Escape'){e.stopImmediatePropagation();setOpen(false)}}
    update()
    const interval=window.setInterval(update,4000)
    window.addEventListener('keydown',escape,true)
    return ()=>{disposed=true;clearInterval(interval);window.removeEventListener('keydown',escape,true)}
  },[open])
  function reveal(){show();setOpen(true)}
  function toggle(i:number){setTasks(all=>all.map((t,j)=>i===j?{...t,done:!t.done}:t))}
  async function run(action:Mission){
    const kind=action.kind
    if(action.kind==='personal'){
      const a=action.action
      if(a.kind==='tasksList')return tasks.map((t,i)=>t.done?'':(i+1)+'. '+t.title).filter(Boolean).join('. ')||'No open tasks.'
      if(a.kind==='taskCount')return tasks.filter(t=>!t.done).length+' tasks remaining.'
      if(a.kind==='completeTask'||a.kind==='reopenTask'){
        if(!tasks[a.index-1])return 'No task with that number.'
        const done=a.kind==='completeTask'
        setTasks(all=>all.map((t,i)=>i===a.index-1?{...t,done}:t))
        return 'Task '+a.index+(done?' completed.':' reopened.')
      }
      return runTool(a)
    }
    if(kind==='close'){setOpen(false);return 'Mission Control closed.'}
    if(kind==='show'){reveal();return 'Mission Control ready.'}
    if(kind==='stats'){
      reveal()
      return times.length?'Median text response, '+percentile(times,.5)+(audio.length?'. Speech, '+percentile(audio,.5):''):'Try a spoken command to measure response time.'
    }
    let message=''
    if(kind==='health'){
      try{
        const v=await readVitals()
        setVitals(v)
        message='CPU '+v.cpu+' percent. Memory '+v.ram+' percent.'+(v.battery==null?'':' Battery '+v.battery+' percent.'+(v.plugged?' Plugged in.':''))
      }catch{message='System readings unavailable.'}
    }else if(kind==='add'){
      if(tasks.length>=30)message='Remove a task first.'
      else {setTasks([...tasks,{title:action.title,done:false}]);message='Task added.'}
    }else if(kind==='next'){
      const index=tasks.findIndex(t=>!t.done)
      if(index>=0)toggle(index)
      message=index>=0?'Completed '+tasks[index].title:'No tasks left.'
    }else{
      const time=Date.now()
      const canStart=!clock.left(time)
      message=clock.run(action,time)
      setNow(time)
      setActive(!!clock.end)
      if(kind==='study'&&canStart){
        const existing=tasks.some(t=>!t.done)
        if(!existing)setTasks(['Choose one topic','Solve a problem from memory','Check the result and note gaps'].map(title=>({title,done:false})))
        setPlan([existing?'Kept your checklist':'Prepared study checklist','Started 25 min timer','Opened focus view'])
        reveal()
      }else if(kind==='cancel'||(canStart&&kind!=='remaining'))setPlan([])
    }
    setNote(message)
    return message
  }
  const done=tasks.filter(t=>t.done).length
  const board=open&&!status.pendingApproval&&<div className="mc-mask" onClick={e=>{if(e.currentTarget===e.target)setOpen(false)}}>
    <div className="mc" role="dialog" aria-label="Mission Control">
      <header><Radio/><h2>Mission Control</h2><small>LOCAL · {status.speaker.toUpperCase()}</small><button aria-label="Close Mission Control" onClick={()=>setOpen(false)}><X/></button></header>
      <div className="mc-metrics">
        {['CPU','Memory','Battery'].map((label,i)=>{
          const value=[vitals?.cpu,vitals?.ram,vitals?.battery][i]
          return <div key={label}><label>{label}</label><b>{value==null?'—':value+'%'}{i===2&&vitals?.plugged?' AC':''}</b><i style={{width:(value||0)+'%'}}/></div>
        })}
      </div>
      <div className="mc-grid"><section className="mc-focus">
        <div className="mc-clock"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="95"/><circle cx="100" cy="100" r="95" pathLength="100" strokeDasharray={100*(clock.total?left/clock.total:1)+' 100'}/></svg>
        <label><Clock3/>{active?'Focusing':clock.held?'Paused':clock.total?'Finished':'Study timer'}</label>
        <strong>{duration(clock.total?left:1500000)}</strong>
        <small>{done} / {tasks.length} tasks</small></div>
        <div className="mc-buttons">{left>0?<><button onClick={()=>void run({kind:active?'pause':'resume'})}>{active?<Pause/>:<Play/>}{active?'Pause':'Resume'}</button><button onClick={()=>void run({kind:'cancel'})}><Square/>Cancel</button></>:<><button onClick={()=>void run({kind:'study'})}><Play/>Study · 25m</button><button onClick={()=>void run({kind:'break'})}>Break · 5m</button></>}</div>
      </section>
      <section className="mc-tasks"><label>Session checklist</label>
        <form onSubmit={e=>{e.preventDefault();if(draft.trim()&&tasks.length<30){void run({kind:'add',title:draft.trim()});setDraft('')}}}>
          <input aria-label="New focus task" maxLength={120} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Say “Add task revise circuits”"/><button aria-label="Add task"><Plus/></button>
        </form>
        <div className="mc-list">{tasks.map((t,i)=><div key={i}><button aria-pressed={t.done} onClick={()=>toggle(i)}>{t.done?<Check/>:<Square/>}{t.title}</button><button aria-label={'Remove '+t.title} onClick={()=>setTasks(tasks.filter((_,j)=>j!==i))}><X/></button></div>)}
        {!tasks.length&&<p>Start a session for a guided checklist, or add your own tasks. Say “Complete next task” as you go.</p>}</div>
        <div className="mc-plan">{plan.map(p=><small key={p}><Check/>{p}</small>)}</div>
      </section></div>
      <section className="mc-personal" aria-label="Session reminders and stopwatch">
        <div><strong>Stopwatch · {elapsed(personal.time(now))}</strong>
          <button onClick={()=>runTool({kind:'stopwatch',verb:personal.running?'pause':'start'})}>{personal.running?'Pause watch':personal.time(now)?'Resume watch':'Start watch'}</button>
          <button disabled={!personal.running} onClick={()=>runTool({kind:'stopwatch',verb:'lap'})}>Lap</button>
          <button onClick={()=>runTool({kind:'stopwatch',verb:'reset'})}>Reset watch</button>
        </div>
        {!!personal.laps.length&&<small>{personal.laps.map((v,i)=>'L'+(i+1)+' '+(v/1000).toFixed(1)+'s').join(' · ')}</small>}
        <small>Session reminders · Say “Remind me to stretch in 20 minutes”</small>
        {personal.reminders.map(r=><div key={r.id}>
          <span>{r.id}. {r.title} · {r.due<=now?'Due':duration(r.due-now)}</span>
          <button onClick={()=>runTool({kind:'cancelReminder',index:r.id})}>{r.due<=now?'Dismiss':'Cancel'}</button>
        </div>)}
      </section>
      <div className="mc-traces"><Activity/><Trace title="First response" values={times}/><Trace title="Speech onset" values={audio}/></div>
      <footer role="status"><button onClick={()=>{voice.current?.telemetry.clear();setTimes([]);setAudio([])}}>Clear timings</button><ChevronRight/>{note}</footer>
    </div>
  </div>
  const notice=!open&&!status.pendingApproval&&personal.due(now).length>0
  return {board:<>{board}{notice&&<button className="mc-due" onClick={reveal}>Reminder due · View</button>}</>,run,reveal,close:()=>setOpen(false),open,clockText:clock.total?duration(left):''}
}
