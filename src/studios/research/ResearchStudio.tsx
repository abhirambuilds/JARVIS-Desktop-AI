import {useEffect, useMemo, useRef, useState} from 'react'
import {
  buildCitationTree,
  buildComparisonMatrix,
  createSampleLibrary,
  detectDisagreements,
  exportDefensePackHtml,
  findResearchGaps,
  formatBibliography,
  inspectReportCitations,
  mergePapers,
  parseBibliography,
  parseResearchVoice,
  type EvidenceCard,
  type PaperRecord,
} from './engine'

export function ResearchStudio({voiceText, onNotice}: {voiceText?: {text: string; id: number} | null; onNotice?: (msg: string) => void}) {
  const seed = useMemo(() => createSampleLibrary(), [])
  const [papers, setPapers] = useState<PaperRecord[]>(seed.papers)
  const [example,setExample] = useState(true)
  const evidence:EvidenceCard[] = example ? seed.evidence : []
  const [methods,setMethods] = useState('FOC, EKF, MPC')
  const [datasets,setDatasets] = useState('LabBench-A, HighTemp-B')
  const [style, setStyle] = useState<'ieee' | 'apa'>('ieee')
  const [focusId, setFocusId] = useState(seed.papers[0].id)
  const [bibInput, setBibInput] = useState('')
  const sampleReport='Our FOC design improves transient response [1]. [CLAIM: Thermal stability under overload]'
  const [reportText, setReportText] = useState(sampleReport)
  const [status, setStatus] = useState('Ready · 3 synthetic sample papers loaded')

  const tree = useMemo(() => buildCitationTree(papers, focusId), [papers, focusId])
  const matrix = useMemo(() => buildComparisonMatrix(evidence, 'settling'), [evidence])
  const disagreements = useMemo(() => detectDisagreements(evidence), [evidence])
  const gaps = useMemo(() => findResearchGaps(papers, methods.split(',').map(x=>x.trim()).filter(Boolean).slice(0,30),
    datasets.split(',').map(x=>x.trim()).filter(Boolean).slice(0,30)), [papers,methods,datasets])
  const bib = useMemo(() => formatBibliography(papers, style), [papers, style])
  const audit = useMemo(() => inspectReportCitations(reportText, papers, evidence), [reportText, papers, evidence])

  const exportPack = () => {
    const html = exportDefensePackHtml({title: 'Project Defense Evidence Pack', abstract: example ? 'Synthetic example for practice only.' : 'Imported bibliography. No source excerpts have been verified.', papers, evidence, style})
    const url = URL.createObjectURL(new Blob([html], {type: 'text/html;charset=utf-8'}))
    const a = document.createElement('a'); a.href = url; a.download = 'defense-evidence-pack.html'; a.click()
    URL.revokeObjectURL(url)
    setStatus('Exported portable defense evidence pack HTML (PDFs & personal paths excluded).')
  }

  const handled=useRef(0)
  useEffect(() => {
    if (!voiceText?.text || handled.current>=voiceText.id) return
    handled.current=voiceText.id
    const cmd = parseResearchVoice(voiceText.text)
    if (!cmd) return
    if (cmd.kind === 'style' && (cmd.value === 'ieee' || cmd.value === 'apa')) { setStyle(cmd.value); onNotice?.(`Switched citations to ${cmd.value.toUpperCase()} style.`) }
    else if (cmd.kind === 'export') { exportPack(); onNotice?.('Exported defense evidence pack.') }
    else if (cmd.kind === 'gaps') onNotice?.(`Found ${gaps.length} unexplored combinations in the local collection.`)
    else if (cmd.kind === 'disagreements') onNotice?.(`Checked ${disagreements.length} evidence pair(s).`)
    else if (cmd.kind === 'inspect') onNotice?.(`${audit.brokenNumeric.length} broken reference(s), ${audit.unsourcedClaims.length} unsourced claim(s).`)
  }, [voiceText?.id])

  return <div className="lec-studio" data-studio="research">
    <div className="lec-bar">
      <button aria-pressed={style === 'ieee'} onClick={() => setStyle('ieee')}>IEEE</button>
      <button aria-pressed={style === 'apa'} onClick={() => setStyle('apa')}>APA</button>
      <button onClick={exportPack}>Export Defense Pack</button>
    </div>
    <p className="lec-note" role="status">{example ? 'Practice library · First import replaces all examples.' : 'Session library · Import contains references only.'} {status}</p>
    <div className="lec-grid">
      <div className="lec-card">
        <h3>Reference Inbox (BibTeX / RIS / CSL-JSON)</h3>
        <textarea aria-label="Paste bibliography" rows={4} style={{width:'100%', background:'#071327', color:'#eaf4ff', border:'1px solid #67a9ff44', borderRadius:6}}
          placeholder="Paste @article{...}, RIS, or CSL-JSON…" value={bibInput} onChange={e => setBibInput(e.target.value)}/>
        <div className="lec-bar" style={{marginTop:6}}>
          <button onClick={() => {
            const parsed = parseBibliography(bibInput)
            const merged = mergePapers(example ? [] : papers, parsed.papers)
            if (!merged.papers.length || !parsed.papers.length) {
              setStatus('No valid references found. The current library is unchanged.')
              return
            }
            if (example) {
              setExample(false)
              setMethods('')
              setDatasets('')
              setFocusId(merged.papers[0].id)
              setReportText(t=>t===sampleReport ? '' : t)
            }
            setPapers(merged.papers)
            setStatus(`Imported ${merged.added}, duplicates ${merged.duplicates}, skipped malformed ${parsed.skipped}.`)
          }}>Import &amp; Dedupe</button>
        </div>
        <h3>Citation Family Tree ({tree.hasCycle ? 'cycle detected' : 'acyclic'})</h3>
        <div className="lec-chips">{papers.map(p => <button key={p.id} aria-pressed={focusId === p.id} onClick={() => setFocusId(p.id)}>{p.id} ({p.year})</button>)}</div>
        <p className="lec-note">Cited: {tree.cited.join(', ') || 'none'} · Citing: {tree.citing.join(', ') || 'none'} · Missing refs: {tree.missingRefs.length}</p>
      </div>
      <div className="lec-card">
        <h3>Comparison Matrix &amp; Disagreements</h3>
        <p className="lec-note">{matrix.reason} ({matrix.rows.length} rows)</p>
        {disagreements.map(d => <p key={d.a + d.b} className="lec-note"><strong>{d.kind}:</strong> {d.detail}</p>)}
        <h3>Research Gaps (collection-scoped)</h3>
        <label>Methods <input value={methods} onChange={e=>setMethods(e.target.value)} placeholder="Comma separated"/></label>
        <label>Datasets <input value={datasets} onChange={e=>setDatasets(e.target.value)} placeholder="Comma separated"/></label>
        <p className="lec-note">Missing tags can also produce gaps. Check the papers before drawing conclusions.</p>
        {gaps.slice(0, 4).map(g => <p key={g.method + g.dataset} className="lec-note">{g.question}</p>)}
      </div>
    </div>
    <div className="lec-grid">
      <div className="lec-card">
        <h3>Formatted References ({style.toUpperCase()})</h3>
        <ol className="lec-note">{bib.entries.map((e, i) => <li key={i}>{e}</li>)}</ol>
      </div>
      <div className="lec-card">
        <h3>Report Citation Inspector</h3>
        <textarea aria-label="Report draft" rows={3} style={{width:'100%', background:'#071327', color:'#eaf4ff', border:'1px solid #67a9ff44', borderRadius:6}}
          value={reportText} onChange={e => setReportText(e.target.value)}/>
        <p className="lec-note">Broken numeric: {audit.brokenNumeric.join(', ') || 'none'} · Unused: {audit.unusedIds.join(', ') || 'none'} · Unsourced claims: {audit.unsourcedClaims.join('; ') || 'none'}</p>
      </div>
    </div>
  </div>
}
