// Phase 16 — Searchable Routine Library UI (22 routines across 10 daily apps, dry-run preview, favorites, enable/disable).
import { useMemo, useState } from 'react'
import { ListChecks, Play, Search, Star, X } from 'lucide-react'
import { RoutineEngine, type Routine, type RoutineAdapter, type RoutineRunReport } from './routines'
import './routine-panel.css'

const previewAdapter: RoutineAdapter = {
  inspect: () => ({
    open: true,
    loggedIn: true,
    online: true,
    unsavedWork: false,
    workspaceTrusted: true,
    unexpectedScreen: false,
    completedSteps: new Set(),
  }),
  execute: (step, params, dryRun) => ({
    ok: true,
    status: 'done',
    detail: `${dryRun ? '[DRY RUN] ' : ''}${step.description}${params.query ? ` ("${params.query}")` : ''}`,
  }),
}

export function RoutinePanel({
  blocked, onPrompt, onCompose, onClose,
}: {
  blocked:boolean
  onCompose:(service:'Gmail'|'WhatsApp')=>void
  onPrompt:(service:'Claude'|'ChatGPT',text:string)=>Promise<boolean>
  onClose: () => void
}) {
  const engine = useMemo(() => {
    const e=new RoutineEngine()
    try {
      const settings=JSON.parse(localStorage.getItem('routine-settings')||'{}')
      for(const r of e.searchLibrary('')){
        if(settings[r.id]){ r.favorite=settings[r.id].favorite===true; r.enabled=settings[r.id].enabled!==false }
      }
    }catch{}
    return e
  }, [])
  function save(){
    const flags=engine.searchLibrary('').map(r=>[r.id,{favorite:r.favorite,enabled:r.enabled}])
    try {localStorage.setItem('routine-settings',JSON.stringify(Object.fromEntries(flags)))}catch{}
    setVer(v=>v+1)
  }
  const [input,setInput]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  async function launch(r:Routine){
    if(blocked||busy||!r.enabled)return
    setReport(null);setNotice('');setBusy(true)
    try{
      if(r.id.endsWith('-compose-reply')){
        onCompose(r.app==='Gmail'?'Gmail':'WhatsApp');onClose();return
      }
      if(r.category==='ai'){
        if(!input.trim()||input.length>800){setNotice('Enter a prompt of up to 800 characters. Include any context explicitly.');return}
        if(await onPrompt(r.app==='Claude'?'Claude':'ChatGPT',input))onClose()
        else setNotice('Could not open review. Check for a pending action.')
        return
      }
      if(r.id==='youtube-open-result'||r.id==='vscode-show-changes'||r.category==='preset'){
        setNotice('Manual steps · '+r.steps.map(s=>s.description).join(' → '));return
      }
      const useInput=['google-search','google-refine','youtube-search','calendar-day-schedule'].includes(r.id)
      if(useInput&&!input.trim()&&r.app!=='Google Calendar'){setNotice('Enter the exact query first.');return}
      setNotice(await window.jarvis.routineOpen(r.id,useInput?input:''))
    }catch{setNotice('Could not open this destination. Check your input, installed app or date.')}
    finally{setBusy(false)}
  }
  const [query, setQuery] = useState('')
  const [ver, setVer] = useState(0)
  const [report, setReport] = useState<RoutineRunReport | null>(null)

  const list: Routine[] = useMemo(() => [...engine.searchLibrary(query)].sort((a,b)=>Number(b.favorite)-Number(a.favorite)), [engine, query, ver])

  function dryRun(id: string) {
    setNotice("")
    setReport(engine.run(id, previewAdapter, {query:input,prompt:input}, { dryRun: true }))
  }

  return <div className="rt-mask" role="dialog" aria-label="Daily app routine library">
    <div className="rt-shell">
      <header className="rt-head">
        <ListChecks size={16} />
        <strong>Routine Library · {list.length} routines (10 apps)</strong>
        <button aria-label="Close routines" onClick={onClose}><X size={14} /></button>
      </header>
      <div className="rt-search">
        <Search size={13} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search apps or routines (e.g. Gmail, workday, Chess)…" />
      </div>
      <div className="rt-search"><input aria-label="Routine input" value={input} onChange={e=>{setInput(e.target.value); setReport(null);setNotice('')}} placeholder="Search query, exact AI prompt or calendar date (YYYY-MM-DD)" /></div>
      <div className="rt-list">
        {list.map(r => <div key={r.id} className={'rt-item' + (r.enabled ? '' : ' is-off')}>
          <div className="rt-meta">
            <strong>{r.name} <small>({r.app})</small></strong>
            <span>{r.prerequisites.join(' · ')} · Example only — {r.examples[0]}</span>
          </div>
          <div className="rt-actions">
            <button aria-label="Toggle favorite" aria-pressed={Boolean(r.favorite)} onClick={() => { engine.toggleFavorite(r.id); save() }}>
              <Star size={12} />
            </button>
            <button onClick={() => { engine.setEnabled(r.id, !r.enabled); save() }}>
              {r.enabled ? 'Enabled' : 'Disabled'}
            </button>
            <button disabled={!r.enabled} onClick={() => dryRun(r.id)}>Dry run</button>
            <button disabled={!r.enabled||busy||blocked} onClick={()=>void launch(r)}>
              <Play size={11} /> {r.category==="ai"?"Review":r.category==="preset"||r.id==="youtube-open-result"||r.id==="vscode-show-changes"?"Steps":"Open"}
            </button>
          </div>
        </div>)}
      </div>
      {(notice||blocked)&&<footer className="rt-foot" role="status">{blocked?'Exit preview and finish any approval to open apps.':notice}</footer>}
      {report && <footer className="rt-foot">
        <b>Simulation · {report.routineId}</b> ({report.status}): {report.steps.map(s => `${s.id}→${s.detail}`).join(' · ')}
      </footer>}
    </div>
  </div>
}
