import {useMemo, useState} from 'react'
import {analyzeRehearsalSpeech, checkPitchBudget, mapSkillsToEvidence, threeWayMerge, validateResumeBullet} from './engine'

export function PortfolioStudio() {
  const [bullet, setBullet] = useState('Cut Jarvis ASR P95 from 2538 ms to 552 ms across 84 synthetic trials')
  const [proof, setProof] = useState('')
  const [duration,setDuration]=useState(10)
  const [experience,setExperience]=useState('Built with TypeScript, React, Electron, Python, FastAPI, ONNX')
  const [speech, setSpeech] = useState('JARVIS runs offline voice recognition and local Qwen inference with uh clear approval gates.')
  const [jd, setJd] = useState('TypeScript, Python, FastAPI, Kubernetes')
  const [ours, setOurs] = useState('line1\nfeature-A')
  const [theirs, setTheirs] = useState('line1\nfeature-B')
  const check = validateResumeBullet(bullet, proof ? [proof] : [], new Set(proof ? [proof] : []))
  const coach = useMemo(() => analyzeRehearsalSpeech(speech, Math.max(1,duration), 0), [speech,duration])
  const skills = useMemo(() => mapSkillsToEvidence(jd.split(',').map(s => s.trim()).filter(Boolean), experience), [jd,experience])
  const merge = useMemo(() => threeWayMerge('line1\nbase', ours, theirs), [ours, theirs])
  const pitch = checkPitchBudget([{name:'Opening',budgetSec:15,actualSec:14},{name:'Voice Demo',budgetSec:40,actualSec:48},{name:'Halo',budgetSec:35,actualSec:28}])

  return <div className="lec-studio" data-studio="portfolio">
    <p className="lec-note">Practice data · Edit the examples to rehearse. Selecting a file does not upload it or validate the claim.</p>
    <div className="lec-grid">
      <div className="lec-card">
        <h3>Evidence-Backed Bullet &amp; Skill Map</h3>
        <input type="text" style={{width:'100%'}} value={bullet} onChange={e => {setBullet(e.target.value); setProof("")}}/>
        <label>Supporting file <input type="file" key={bullet} onChange={e=>setProof(e.target.files?.[0]?.name ?? '')}/></label>
        <p className="lec-note">{check.ok ? proof ? 'File selected. Verify the claim manually.' : 'No numeric claim detected.' : check.reason}</p>
        <label>Experience <input value={experience} onChange={e=>setExperience(e.target.value)}/></label>
        <input type="text" style={{width:'100%'}} value={jd} onChange={e => setJd(e.target.value)} aria-label="Job description skills"/>
        <p className="lec-note">Text matches: {skills.matched.join(', ')} · Gaps (unproven): {skills.gaps.join(', ') || 'none'}</p>
      </div>
      <div className="lec-card">
        <h3>Speaking Coach, Pitch Budget &amp; Git Merge Sim</h3>
        <input type="text" style={{width:'100%'}} value={speech} onChange={e => setSpeech(e.target.value)}/>
        <p className="lec-note"><label>Delivery seconds <input type="number" min={1} value={duration} onChange={e=>setDuration(Number(e.target.value))}/></label> {coach.words} words · {coach.wpm} WPM · {coach.fillerCount} filler(s) · Example pitch overrun: {pitch.overrunSegments.join(', ') || 'none'}</p>
        <div className="lec-bar">
          <textarea rows={2} value={ours} onChange={e => setOurs(e.target.value)} style={{flex:1, background:'#071327', color:'#eaf4ff'}}/>
          <textarea rows={2} value={theirs} onChange={e => setTheirs(e.target.value)} style={{flex:1, background:'#071327', color:'#eaf4ff'}}/>
        </div>
        <pre className="lec-note" style={{whiteSpace:'pre-wrap'}}>Conflict={String(merge.conflict)}{'\n'}{merge.merged}</pre>
      </div>
    </div>
  </div>
}
