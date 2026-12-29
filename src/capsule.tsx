import {useEffect,useState} from 'react'
import {
  Check,ChevronDown,ChevronUp,FileSpreadsheet,History,Maximize2,
  Mic,MicOff,ShieldCheck,Sparkles,Square,X,
} from 'lucide-react'
import type {VoiceController,VoiceStatus} from './voice'
import './capsule.css'

export type StepEntry={id:number;at:string;status:'running'|'done'|'guide'|'blocked'|'cancelled';title:string}

type PrivacyState={enabled:boolean;defaultKeywords:string[];customKeywords:string[]}
type OfficePreview={
  kind:'table'|'json'|'text'
  name:string
  headers?:string[]
  rows?:string[][]
  totalRows?:number
  matchedRows?:number
  preview?:string
  readOnly:boolean
}

export function FloatingCapsule({
  voice,
  status,
  steps,
  companion,
  onToggleCompanion,
  onOpenNotes,
  onExit,
}:{
  voice:VoiceController
  status:VoiceStatus
  steps:StepEntry[]
  companion:boolean
  onToggleCompanion:()=>void
  onOpenNotes?:()=>void
  onExit:()=>void
}){
  const [expanded,setExpanded]=useState(false)
  const [tab,setTab]=useState<'steps'|'privacy'|'office'>('steps')
  const [draft,setDraft]=useState('')
  const [privacy,setPrivacy]=useState<PrivacyState>({enabled:true,defaultKeywords:[],customKeywords:[]})
  const [newRule,setNewRule]=useState('')
  const [officePath,setOfficePath]=useState('')
  const [officeFilter,setOfficeFilter]=useState('')
  const [officeData,setOfficeData]=useState<OfficePreview|null>(null)
  const [officeMsg,setOfficeMsg]=useState('')

  const review=Boolean(status.pendingApproval)
  useEffect(()=>{
    void window.jarvis.setCapsuleOverlay(true,expanded||review).catch(onExit)
  },[expanded,review])
  useEffect(()=>()=>{void window.jarvis.setCapsuleOverlay(false)},[])

  useEffect(()=>{
    void window.jarvis.getPrivacy().then(setPrivacy).catch(()=>{})
  },[])

  async function savePrivacy(next:{enabled:boolean;customKeywords:string[]}){
    try{
      const saved=await window.jarvis.setPrivacy(next)
      setPrivacy(saved)
    }catch{}
  }

  async function addRule(){
    const clean=newRule.trim().toLowerCase()
    if(!clean)return
    setNewRule('')
    const customKeywords=[...new Set([...privacy.customKeywords,clean])]
    await savePrivacy({enabled:privacy.enabled,customKeywords})
  }

  async function removeRule(kw:string){
    const customKeywords=privacy.customKeywords.filter(k=>k!==kw)
    await savePrivacy({enabled:privacy.enabled,customKeywords})
  }

  async function pickOffice(){
    setOfficeMsg('')
    const chosen=await window.jarvis.pickOfficeFile()
    if(!chosen)return
    setOfficeData(null)
    setOfficePath(chosen)
    await runOfficePreview(chosen,officeFilter)
  }

  async function runOfficePreview(target=officePath,filter=officeFilter){
    if(!target)return
    try{
      const res=await fetch('/office/preview',{
        method:'POST',
        headers:{Authorization:'Bearer '+location.hash.slice(1),'Content-Type':'application/json'},
        body:JSON.stringify({path:target,filter}),
      })
      const data=await res.json()
      if(!res.ok)throw Error(data.detail||'Preview failed.')
      setOfficeData(data)
      setOfficeMsg('Read-only preview — original file untouched.')
    }catch(e){
      setOfficeMsg(e instanceof Error?e.message:'Could not preview file.')
    }
  }

  async function makeSafeCopy(){
    if(!officePath)return
    if(status.previewActions||status.pendingApproval){setOfficeMsg('Finish approval and exit guide mode before exporting.');return}
    try{
      const res=await fetch('/office/safe-copy',{
        method:'POST',
        headers:{Authorization:'Bearer '+location.hash.slice(1),'Content-Type':'application/json'},
        body:JSON.stringify({path:officePath,filter:officeFilter}),
      })
      const data=await res.json()
      if(!res.ok)throw Error(data.detail||'Copy failed.')
      setOfficeMsg(data.preview?'Preview only — no file saved.':`Saved separate copy: ${data.copyName}`)
    }catch(e){
      setOfficeMsg(e instanceof Error?e.message:'Could not create safe copy.')
    }
  }

  const pending=status.pendingApproval
  const stateLabel=pending?'APPROVAL':status.previewActions?'GUIDE ONLY':status.stage.toUpperCase()

  return <section className={'cap-shell'+(expanded?' is-expanded':'')} role="region" aria-label="Floating JARVIS capsule">
    <div className="cap-bar">
      <button
        className={'cap-mic'+(status.mic?' is-on':'')}
        title={status.mic?'Mute microphone':'Enable microphone'}
        onClick={()=>{if(status.mic)voice.mute();else void voice.enable().then(()=>voice.listen())}}
      >
        {status.mic?<Mic size={15}/>:<MicOff size={15}/>}
      </button>
      <span className={'cap-pill'+(status.previewActions?' is-guide':'')}>{status.speaker.toUpperCase()} · {stateLabel}</span>
      <form className="cap-form" onSubmit={e=>{
        e.preventDefault()
        if(!draft.trim())return
        const q=draft;setDraft('')
        void voice.runCommand(q)
      }}>
        <input
          value={draft}
          onChange={e=>setDraft(e.target.value)}
          placeholder={pending?'Say “yes confirm” or “cancel”…':'Ask, annotate, or steer…'}
          aria-label="Capsule command input"
        />
      </form>
      <button
        className={'cap-chip'+(status.previewActions?' is-active':'')}
        title="Guide-Only highlights & previews without clicking or typing"
        onClick={()=>voice.setPreviewActions(!status.previewActions)}
      >
        {status.previewActions?'Guide':'Act'}
      </button>
      {(status.stage==='speaking'||status.stage==='processing')&&
        <button className="cap-stop" title="Stop (Esc)" onClick={()=>voice.listen()}><Square size={12}/></button>}
      <button title="Toggle details (steps, privacy, office)" onClick={()=>setExpanded(v=>!v)}>
        {expanded?<ChevronUp size={15}/>:<ChevronDown size={15}/>}
      </button>
      <button title="Return to full window" onClick={onExit}><Maximize2 size={14}/></button>
    </div>

    {pending&&<div className="cap-approval">
      <span style={{overflow:'auto',maxHeight:94,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>
        <strong>{pending.target}</strong> {pending.summary}
        {Object.entries(pending.parameters).map(([key,value])=><div key={key}><b>{key}</b> {value}</div>)}
      </span>
      <div>
        <button className="cap-ok" onClick={()=>void voice.confirmPending()}><Check size={12}/> Confirm</button>
        <button onClick={()=>voice.cancelPending()}><X size={12}/> Cancel</button>
      </div>
    </div>}

    {!pending&&(status.error||status.reply)&&!expanded&&
      <div className="cap-reply">{status.error||status.reply}</div>}

    {expanded&&<div className="cap-drawer">
      <div className="cap-tabs">
        <button aria-pressed={tab==='steps'} onClick={()=>setTab('steps')}><History size={12}/> Steps ({steps.length})</button>
        <button aria-pressed={tab==='privacy'} onClick={()=>setTab('privacy')}><ShieldCheck size={12}/> Privacy ({privacy.enabled?'ON':'OFF'})</button>
        <button aria-pressed={tab==='office'} onClick={()=>setTab('office')}><FileSpreadsheet size={12}/> Files</button>
        {onOpenNotes&&<button onClick={onOpenNotes}>Notes</button>}
        <button aria-pressed={companion} onClick={onToggleCompanion}><Sparkles size={12}/> Orb</button>
      </div>

      {tab==='steps'&&<div className="cap-list">
        <div className="cap-models">
          <span>SESSION</span> Local tools · Last 20 steps · No automatic sharing
        </div>
        {steps.length===0?<p className="cap-empty">No recent steps yet. Speak or type a task above.</p>
          :steps.slice(0,12).map(s=><div key={s.id} className={'cap-step is-'+s.status}>
            <time>{s.at}</time><b>{s.status.toUpperCase()}</b><span>{s.title}</span>
          </div>)}
      </div>}

      {tab==='privacy'&&<div className="cap-list">
        <label className="cap-toggle">
          <input type="checkbox" checked={privacy.enabled} onChange={e=>void savePrivacy({enabled:e.target.checked,customKeywords:privacy.customKeywords})}/>
          Block screen capture when sensitive apps are focused (1Password, Bitwarden, banking, incognito…)
        </label>
        <form className="cap-rule-form" onSubmit={e=>{e.preventDefault();void addRule()}}>
          <input value={newRule} onChange={e=>setNewRule(e.target.value)} placeholder="Add blocked app/title keyword…"/>
          <button type="submit">Add</button>
        </form>
        <div className="cap-tags">
          {privacy.customKeywords.map(kw=><button key={kw} onClick={()=>void removeRule(kw)}>{kw} <X size={10}/></button>)}
          {privacy.customKeywords.length===0&&<small>Built-in shield active ({privacy.defaultKeywords.length} rules). Add custom apps above.</small>}
        </div>
      </div>}

      {tab==='office'&&<div className="cap-list">
        <div className="cap-office-row">
          <button onClick={()=>void pickOffice()}>Pick CSV / XLSX / JSON / TXT</button>
          {officePath&&<>
            <input value={officeFilter} onChange={e=>setOfficeFilter(e.target.value)} placeholder="Filter rows/lines…"/>
            <button onClick={()=>void runOfficePreview()}>Filter</button>
            <button onClick={()=>void makeSafeCopy()}>Save safe copy</button>
          </>}
        </div>
        {officeMsg&&<small className="cap-note">{officeMsg}</small>}
        {officeData?.kind==='table'&&<div className="cap-table-wrap">
          <table>
            <thead><tr>{officeData.headers?.slice(0,5).map((h,i)=><th key={i}>{h}</th>)}</tr></thead>
            <tbody>{officeData.rows?.slice(0,6).map((r,ri)=><tr key={ri}>{r.slice(0,5).map((c,ci)=><td key={ci}>{c}</td>)}</tr>)}</tbody>
          </table>
          <small>{officeData.matchedRows} of {officeData.totalRows} rows · Read-only</small>
        </div>}
        {officeData&&officeData.kind!=='table'&&<pre className="cap-pre">{officeData.preview?.slice(0,800)}</pre>}
      </div>}
    </div>}
  </section>
}
