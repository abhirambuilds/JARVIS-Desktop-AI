import {useEffect, useRef, useState} from 'react'
import {classesNeededForTarget} from '../semester/engine'
import {daysTo,readBuild,validAttendance,type DashboardData} from '../session'
import {applyDictionary,detectNoticeChange,classifyBuildStatus, parseDashboardRequest, sanitizeDashboardLayout, swapDashboardWidgets, type WidgetId} from './engine'

const titles:Record<WidgetId,string>={
  'next-lab':'Next lab','current-build':'Build log','exam-countdown':'Exam countdown',
  'circuit-plot':'Simulated RC curve','attendance':'Attendance scenario','inbox':'Session notices'
}
const key='jarvis.dashboard.layout.v1'
const initial=()=> {
  try {
    const saved=sanitizeDashboardLayout(JSON.parse(localStorage.getItem(key)??'null'))
    if(saved.length)return saved
  }catch{/* Use a safe layout if local storage is disabled. */}
  return parseDashboardRequest('attendance, current build, exam countdown, circuit plot')
}

export function ProactiveStudio({voiceText,onNotice,data}:{voiceText?:{text:string;id:number}|null;onNotice?:(msg:string)=>void;data:DashboardData}){
  const [spoken,setSpoken]=useState('vlsi')
  const [written,setWritten]=useState('VLSI')
  const [sample,setSample]=useState('Studying vlsi design flow today.')
  const [before,setBefore]=useState('Exam 10 May at 09:30 · 42 views')
  const [after,setAfter]=useState('Exam 10 May at 09:30 · 99 views')
  const [layoutReq,setLayoutReq]=useState('')
  const [widgets,setWidgets]=useState<WidgetId[]>(initial)
  const [exam,setExam]=useState('')
  const [lab,setLab]=useState('')
  const [log,setLog]=useState('')
  const [message,setMessage]=useState('Choose the cards below or describe your dashboard.')
  const [events,setEvents]=useState<string[]>([])
  const [now,setNow]=useState(()=>new Date())
  const handled=useRef(0)
  const notify=(msg:string)=>{
    setMessage(msg)
    setEvents(e=>[msg,...e].slice(0,8))
  }
  useEffect(()=>{
    const id=setInterval(()=>setNow(new Date()),60000)
    return ()=>clearInterval(id)
  },[])
  const build=(text:string)=>{
    const next=parseDashboardRequest(text)
    const msg=next.length?'Dashboard updated with '+next.length+' cards.':'No matching widgets. Your layout is unchanged.'
    if(next.length)setWidgets(next)
    notify(msg)
    return msg
  }
  useEffect(()=>{
    if(!voiceText || handled.current>=voiceText.id)return
    handled.current=voiceText.id
    setLayoutReq(voiceText.text)
    onNotice?.(build(voiceText.text))
  },[voiceText?.id])
  function save(clear=false){
    try{
      if(clear)localStorage.removeItem(key)
      else localStorage.setItem(key,JSON.stringify(widgets))
      notify(clear?'Saved layout removed.':'Saved card order only on this device.')
    }catch{notify('Storage unavailable. Your layout remains in this session.')}
  }
  const describe=(id:WidgetId)=>{
    switch(id){
      case 'current-build':{
        const code=readBuild(log)
        return code===null?'Unknown · no final exit code':classifyBuildStatus(code,100,false)+' · exit '+code
      }
      case 'attendance':{
        const a=data.attendance
        if(!a)return 'Visit Semester to set the class counts.'
        if(!validAttendance(a))return 'Check the counts and target in Semester.'
        const result=classesNeededForTarget(a.attended,a.total,a.target)
        return a.attended+'/'+a.total+' · '+result.currentPct+'% · '+(result.impossible?'Target unreachable':'Need '+result.needed+' more for '+a.target+'%')
      }
      case 'circuit-plot':{
        const c=data.circuit
        if(!c)return 'Visit Eng Lab to set R and C.'
        const tau=c.rVal*c.cValUf/1e6
        return <>τ = {Number(tau.toPrecision(5))} s · 0 to {Number((5*tau).toPrecision(5))} s
          <svg viewBox="0 0 200 48" style={{display:'block',width:'100%',maxHeight:68}} aria-label="Simulated charging curve">
            <polyline stroke="#60e4fc" strokeWidth="2" fill="none" points={Array.from({length:51},(_,i)=>[i*4,45-42*(1-Math.exp(-i/10))].join(',')).join(' ')}/>
          </svg></>
      }
      case 'exam-countdown':{
        const d=daysTo(exam,now)
        return d===null?'Set your exam date.':d===0?'Today':d>0?d+' days remaining':-d+' days ago'
      }
      case 'next-lab':return lab?new Date(lab).toLocaleString()+(new Date(lab)<now?' · passed':''):'Set your next lab time.'
      case 'inbox':return events.length?events.map((e,i)=><div key={i}>{e}</div>):'No dashboard activity yet.'
    }
  }
  return <div className="lec-studio" data-studio="proactive">
    <div className="lec-card">
      <h3>Custom dashboard</h3>
      <div className="lec-bar">
        <input type="text" aria-label="Dashboard request" placeholder="Show my exam countdown and attendance" value={layoutReq} onChange={e=>setLayoutReq(e.target.value)}/>
        <button onClick={()=>build(layoutReq)}>Build</button>
        <button disabled={!widgets.length} onClick={()=>save()}>Save layout</button>
        <button onClick={()=>save(true)}>Forget saved layout</button>
      </div>
      <p className="lec-note" role="status">{message}</p>
      <div className="lec-chips">{(Object.keys(titles) as WidgetId[]).map(id=>
        <button key={id} aria-pressed={widgets.includes(id)} onClick={()=>setWidgets(ws=>ws.includes(id)?ws.filter(w=>w!==id):[...ws,id])}>{titles[id]}</button>
      )}</div>
    </div>
    <div className="lec-grid">{widgets.map((id,i)=><section className="lec-card" key={id} data-widget={id}>
      <div className="lec-bar"><h3>{titles[id]}</h3>
        <button disabled={!i} aria-label={'Move '+titles[id]+' earlier'} onClick={()=>setWidgets(w=>swapDashboardWidgets(w,i,i-1))}>←</button>
        <button disabled={i===widgets.length-1} aria-label={'Move '+titles[id]+' later'} onClick={()=>setWidgets(w=>swapDashboardWidgets(w,i,i+1))}>→</button>
      </div>
      <div className="lec-note">{describe(id)}</div>
      {id==='exam-countdown'&&<input type="date" aria-label="Exam date" value={exam} onChange={e=>setExam(e.target.value)}/>}
      {id==='next-lab'&&<input type="datetime-local" aria-label="Next lab" value={lab} onChange={e=>setLab(e.target.value)}/>}
      {id==='current-build'&&<textarea aria-label="Build log excerpt" maxLength={16000} value={log} rows={2} placeholder="Paste sanitized output ending with exit code 0 or another code" onChange={e=>setLog(e.target.value)}/>}
    </section>)}</div>
    <details className="lec-card"><summary>Dictionary preview and notice comparison</summary>
      <p className="lec-note">Session previews only. These do not change global dictation or watch a website.</p>
      <div className="lec-bar">
        <input type="text" aria-label="Spoken form" value={spoken} maxLength={80} onChange={e=>setSpoken(e.target.value)}/>
        <input type="text" aria-label="Written form" value={written} maxLength={80} onChange={e=>setWritten(e.target.value)}/>
        <input type="text" aria-label="Dictation sample" maxLength={1000} value={sample} onChange={e=>setSample(e.target.value)}/>
      </div>
      <p className="lec-note">{applyDictionary(sample,[{spoken,written}])}</p>
      <div className="lec-bar">
        <input type="text" aria-label="Previous notice" value={before} onChange={e=>setBefore(e.target.value)}/>
        <input type="text" aria-label="Updated notice" value={after} onChange={e=>setAfter(e.target.value)}/>
      </div>
      <p className="lec-note">{detectNoticeChange(before,after)?'Notice changed':'No meaningful change detected'}</p>
    </details>
  </div>
}
