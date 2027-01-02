import {useEffect, useMemo, useRef, useState} from 'react'
import {diffFolders} from './engine'
import {scanFolder, peekText, type Snapshot} from './files'

function signature(s:Snapshot){
  return Object.fromEntries(s.entries.map(e=>[e.path,e.hash]))
}
export function FolderTools(){
  const [ignore,setIgnore]=useState('node_modules, .git, dist, .venv')
  const [left,setLeft]=useState<Snapshot>()
  const [right,setRight]=useState<Snapshot>()
  const [busy,setBusy]=useState(false)
  const [note,setNote]=useState('')
  const [preview,setPreview]=useState('')
  const active=useRef<AbortController|null>(null)
  const serial=useRef(0)
  useEffect(()=>()=>{active.current?.abort();serial.current++},[])
  const diff=useMemo(()=>left && right && !left.skipped && !right.skipped ?
    diffFolders(signature(left),signature(right),[]) : undefined,[left,right])
  const peek=async (file:File)=>{
    const n=++serial.current
    setPreview('')
    try{
      const text=await peekText(file)
      if(n===serial.current)setPreview(file.name+' · '+file.size+' bytes · UTF-8\n'+text)
    }catch{if(n===serial.current)setPreview('Cannot preview as UTF-8 text.')}
  }
  const scan=async(files:File[],side:'A'|'B')=>{
    active.current?.abort()
    const ctl=new AbortController()
    active.current=ctl
    const complete=side==='A'?setLeft:setRight
    complete(undefined)
    setBusy(true)
    setNote('Reading '+side+' locally…')
    try{
      const result=await scanFolder(files,ignore.split(',').map(x=>x.trim()).filter(Boolean),
        ctl.signal,n=>setNote('Read '+n+' files from '+side))
      if(ctl.signal.aborted)return
      complete(result)
      setNote('Folder '+side+' scanned.')
    }catch(error){
      if(active.current===ctl)setNote(ctl.signal.aborted?'Cancelled.':error instanceof Error?error.message:'Cannot read the folder.')
    }finally{if(active.current===ctl)setBusy(false)}
  }
  const clear=()=>{
    active.current?.abort()
    active.current=null
    setBusy(false)
    setNote('')
    setLeft(undefined)
    setRight(undefined)
    setPreview('')
    serial.current++
  }
  const save=()=>{
    if(!diff)return
    const url=URL.createObjectURL(new Blob([JSON.stringify({ignore,...diff},null,2)],{type:'application/json'}))
    const a=document.createElement('a')
    a.href=url
    a.download='folder-changes.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  return <div className="lec-card" data-file-tools="">
    <h3>Local file inspector</h3>
    <p className="lec-note">Read only · 5,000 files, 256 MiB per folder. Previews show plain text. Files stay on this device.</p>
    <div className="lec-bar">
      <label>Preview text <input type="file" onChange={e=>{
        const file=e.target.files?.[0]
        if(file)void peek(file)
        e.target.value=''
      }}/></label>
      <button onClick={clear}>Clear files</button>
    </div>
    {preview && <pre style={{maxHeight:180,overflow:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{preview}</pre>}
    <label>Ignore names <input value={ignore} disabled={busy} onChange={e=>{clear();setIgnore(e.target.value)}}/></label>
    <div className="lec-grid">{(['A','B'] as const).map(side=>{
      const s=side==='A'?left:right
      return <div key={side} style={{minWidth:0,overflowWrap:'anywhere'}}>
        <label>Folder {side} <input aria-label={'Folder '+side} type="file" multiple {...{webkitdirectory:''}} disabled={busy}
          onChange={e=>{
            const list=Array.from(e.target.files??[])
            e.target.value=''
            if(list.length)void scan(list,side)
          }}/></label>
        {s && <><p className="lec-note">{s.entries.length} files · {s.duplicates.length} exact groups · {s.savings} redundant bytes</p>
          {s.skipped>0 && <p role="alert">{s.skipped} over 16 MiB. Comparison paused to prevent a misleading result. Exclude them or choose a smaller folder.</p>}
          <div style={{maxHeight:160,overflow:'auto'}}>{s.duplicates.map(g=>
            <details key={g[0]}><summary>{g.length} copies · {g[0]}</summary>{g.map(p=><div key={p}>{p}</div>)}</details>)}</div></>}
      </div>
    })}</div>
    <div className="lec-bar"><span role="status">{note}</span>
      {busy && <button onClick={()=>active.current?.abort()}>Cancel scan</button>}
      {diff && <button onClick={save}>Export relative paths</button>}
    </div>
    {diff && <div data-folder-result="" style={{maxHeight:180,overflow:'auto',overflowWrap:'anywhere'}}>
      {Object.entries({...diff,renamed:diff.renamed.map(x=>x.from+' → '+x.to)}).map(([k,items])=>
        <p key={k} className="lec-note">{k} ({items.length}) · {items.join(' · ')}</p>)}
    </div>}
  </div>
}
