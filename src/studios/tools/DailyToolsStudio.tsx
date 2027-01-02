import {FolderTools} from './FolderTools'
import {useMemo, useState, useEffect} from 'react'
import {ClipboardShelf, contrastRatio, measureScreenGap, planBatchRename, renderTemplate, sanitizeTabCollection} from './engine'

export function DailyToolsStudio() {
  const [fg, setFg] = useState('#e8f3ff')
  const [bg, setBg] = useState('#051022')
  const [dpi, setDpi] = useState(1.25)
  const [expNum, setExpNum] = useState('4')
  const [clipText, setClipText] = useState('')
  const [shelf, setShelf] = useState<Array<{id:string;label:string;text:string}>>([])
  const [clipMsg, setClipMsg] = useState('')
  const [tabInput, setTabInput] = useState('https://example.com/paper?id=1&token=secret\nhttps://example.com/paper?id=1')
  const shelfRef = useMemo(() => new ClipboardShelf(), [])

  const contrast = useMemo(() => contrastRatio(fg, bg), [fg, bg])
  const ruler = useMemo(() => measureScreenGap({x: -100, y: 20}, {x: 120, y: 20}, dpi), [dpi])
  const tpl = useMemo(() => renderTemplate('Lab Report · Experiment {{num}} · Date: {{date}}', {num: expNum, date: new Date().toISOString().slice(0, 10)}), [expNum])
  const rename = useMemo(() => planBatchRename(['img1.png', 'img2.png', 'img3.png'], 'exp4'), [])
  const tabs = useMemo(() => sanitizeTabCollection(tabInput.split('\n')), [tabInput])
  useEffect(()=>{
    const timer=setInterval(()=>setShelf(shelfRef.active()),30000)
    return ()=>clearInterval(timer)
  },[shelfRef])

  return <div className="lec-studio" data-studio="tools">
    <div className="lec-grid">
      <div className="lec-card">
        <h3>WCAG Color Contrast &amp; DPI Ruler</h3>
        <div className="lec-bar">
          <input type="color" value={fg} onChange={e => setFg(e.target.value)} aria-label="Foreground"/>
          <input type="color" value={bg} onChange={e => setBg(e.target.value)} aria-label="Background"/>
          <span className="lec-note">{contrast ? `${contrast.ratio}:1 · AA=${contrast.aa} AAA=${contrast.aaa}` : 'invalid'}</span>
        </div>
        <div style={{padding:'6px 10px', borderRadius:6, color:fg, background:bg, border:'1px solid #63d8ff44', marginTop:6}}>Sample text preview</div>
        <p className="lec-note">Ruler (−100→120 @ {dpi * 100}% DPI): logical={ruler.logicalDx}px, physical={ruler.physicalDx}px</p>
        <input type="range" min={1} max={2} step={0.25} value={dpi} onChange={e => setDpi(Number(e.target.value))}/>
        <h3>Explicit Clipboard Shelf</h3>
        <div className="lec-bar">
          <input type="text" placeholder="Paste snippet to pin…" value={clipText} onChange={e => setClipText(e.target.value)}/>
          <button onClick={() => {
            const res = shelfRef.pin('Pinned', clipText)
            if (res.ok) { setShelf(shelfRef.active()); setClipText(''); setClipMsg('Pinned locally.') }
            else setClipMsg(res.error || 'Blocked.')
          }}>Pin</button>
        </div>
        <p className="lec-note">{clipMsg || `${shelf.length} item(s) pinned (no background recording).`}</p>
        {shelf.map(item=><details key={item.id}><summary>{item.label}</summary>
          <textarea aria-label="Pinned text" readOnly value={item.text} onFocus={e=>e.target.select()}/>
          <button onClick={()=>{shelfRef.remove(item.id);setShelf(shelfRef.active());setClipMsg('')}}>Remove</button></details>)}
      </div>
      <div className="lec-card">
        <h3>Templates, Batch Rename &amp; Tabs</h3>
        <div className="lec-bar">
          <label className="lec-note">Exp # <input type="text" value={expNum} onChange={e => setExpNum(e.target.value)} style={{width:48}}/></label>
          <span className="lec-note">{tpl.ok ? tpl.text : `Missing: ${tpl.missing?.join(', ')}`}</span>
        </div>
        <p className="lec-note">Example rename preview: {rename.ops.map(o => `${o.from}→${o.to}`).join(', ')}</p>
        <textarea rows={2} style={{width:'100%', background:'#071327', color:'#eaf4ff'}} value={tabInput} onChange={e => setTabInput(e.target.value)}/>
        <p className="lec-note">Sanitized tabs ({tabs.tabs.length}, dropped {tabs.dropped}): {tabs.tabs.join(' | ')}</p>
      </div>
    </div>
    <FolderTools/>
  </div>
}
