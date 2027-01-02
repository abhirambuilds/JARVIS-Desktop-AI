import {useMemo, useState} from 'react'
import {analyzeRehearsalSpeech, checkPitchBudget, mapSkillsToEvidence, threeWayMerge, validateResumeBullet} from './engine'

export function PortfolioStudio() {
  const [bullet, setBullet] = useState('Cut Jarvis ASR P95 from 2538 ms to 552 ms across 84 synthetic trials')
  const [hasProof, setHasProof] = useState(true)
  const [speech, setSpeech] = useState('JARVIS runs offline voice recognition and local Qwen inference with uh clear approval gates.')
  const [jd, setJd] = useState('TypeScript, Python, FastAPI, Kubernetes')
  const [ours, setOurs] = useState('line1\nfeature-A')
  const [theirs, setTheirs] = useState('line1\nfeature-B')
  const check = validateResumeBullet(bullet, hasProof ? ['bench-84'] : [], new Set(['bench-84']))
  const coach = useMemo(() => analyzeRehearsalSpeech(speech, 10, 2), [speech])
  const skills = useMemo(() => mapSkillsToEvidence(jd.split(',').map(s => s.trim()).filter(Boolean), 'Built with TypeScript, React, Electron, Python, FastAPI, ONNX'), [jd])
  const merge = useMemo(() => threeWayMerge('line1\nbase', ours, theirs), [ours, theirs])
  const pitch = checkPitchBudget([{name:'Opening',budgetSec:15,actualSec:14},{name:'Voice Demo',budgetSec:40,actualSec:48},{name:'Halo',budgetSec:35,actualSec:28}])

  return <div className="lec-studio" data-studio="portfolio">
    <div className="lec-grid">
      <div className="lec-card">
        <h3>Evidence-Backed Bullet &amp; Skill Map</h3>
        <input type="text" style={{width:'100%'}} value={bullet} onChange={e => setBullet(e.target.value)}/>
        <label className="lec-note"><input type="checkbox" checked={hasProof} onChange={e => setHasProof(e.target.checked)}/> Attach proof ID `bench-84`</label>
        <p className="lec-note">{check.ok ? 'Verified bullet' : check.reason}</p>
        <input type="text" style={{width:'100%'}} value={jd} onChange={e => setJd(e.target.value)} aria-label="Job description skills"/>
        <p className="lec-note">Matched: {skills.matched.join(', ')} · Gaps (unproven): {skills.gaps.join(', ') || 'none'}</p>
      </div>
      <div className="lec-card">
        <h3>Speaking Coach, Pitch Budget &amp; Git Merge Sim</h3>
        <input type="text" style={{width:'100%'}} value={speech} onChange={e => setSpeech(e.target.value)}/>
        <p className="lec-note">{coach.words} words · {coach.wpm} WPM · {coach.fillerCount} filler(s) · Pitch overrun: {pitch.overrunSegments.join(', ') || 'none'}</p>
        <div className="lec-bar">
          <textarea rows={2} value={ours} onChange={e => setOurs(e.target.value)} style={{flex:1, background:'#071327', color:'#eaf4ff'}}/>
          <textarea rows={2} value={theirs} onChange={e => setTheirs(e.target.value)} style={{flex:1, background:'#071327', color:'#eaf4ff'}}/>
        </div>
        <pre className="lec-note" style={{whiteSpace:'pre-wrap'}}>Conflict={String(merge.conflict)}{'\n'}{merge.merged}</pre>
      </div>
    </div>
  </div>
}
