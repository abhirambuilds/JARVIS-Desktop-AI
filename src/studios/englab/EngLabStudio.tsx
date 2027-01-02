import type {Circuit} from '../session'
import {useEffect, useMemo, useRef, useState} from 'react'
import {
  aliasedFrequency,
  bodePoint,
  computeUncertainty,
  inclinePhysics,
  measureProbe,
  parseEngLabVoice,
  parseSpokenCircuit,
  rcCurve,
  sampleSineWave,
  secondOrderStep,
  serializeExperiment,
  solveDcCircuit,
} from './engine'

export function EngLabStudio({voiceText, onNotice, onCircuit}: {onCircuit:(v:Circuit)=>void; voiceText?: {text: string; id: number} | null; onNotice?: (msg: string) => void}) {
  const [circuitPrompt, setCircuitPrompt] = useState('Connect a 9 volt source to two 1 kiloohm resistors in series')
  const [rVal, setRVal] = useState(1000)
  const [cValUf, setCValUf] = useState(100)
  const [zeta, setZeta] = useState(0.4)
  const [sigHz, setSigHz] = useState(900)
  const [fsHz, setFsHz] = useState(1000)
  const [angleDeg, setAngleDeg] = useState(30)
  const [readings, setReadings] = useState('10.1, 10.0, 9.9, 10.2, 9.8')
  const [status, setStatus] = useState('SIMULATED EDUCATIONAL MODELS · Zero hardware connected')

  useEffect(()=>onCircuit({rVal,cValUf}),[rVal,cValUf,onCircuit])
  const [probe,setProbe]=useState('R2')
  const parsed = useMemo(() => parseSpokenCircuit(circuitPrompt), [circuitPrompt])
  const solved = useMemo(() => parsed.graph ? solveDcCircuit(parsed.graph) : null, [parsed])
  const rc1 = useMemo(() => rcCurve(rVal, cValUf * 1e-6, 5, true, 40), [rVal, cValUf])
  const rc2 = useMemo(() => rcCurve(rVal, cValUf * 2e-6, 5, true, 40), [rVal, cValUf])
  const bode = useMemo(() => bodePoint(1 / (2 * Math.PI * rVal * cValUf * 1e-6), rVal, cValUf * 1e-6), [rVal, cValUf])
  const scope = useMemo(() => sampleSineWave(50, 5, 0, 2000, 0.04), [])
  const aliasHz = aliasedFrequency(sigHz, fsHz)
  const step = useMemo(() => secondOrderStep(zeta, 4), [zeta])
  const incline = useMemo(() => inclinePhysics(2, angleDeg, 0.2, 0.1, 1), [angleDeg])
  const unc = useMemo(() => {
    const nums = readings.split(',').map(s => s.trim() ? Number(s) : NaN)
    return computeUncertainty(nums, nums.map(() => 'V'), 0.1)
  }, [readings])

  const handled=useRef(0)
  useEffect(() => {
    if (!voiceText?.text || handled.current>=voiceText.id) return
    handled.current=voiceText.id
    const cmd = parseEngLabVoice(voiceText.text)
    if (!cmd) return
    if (cmd.kind === 'circuit' && cmd.value) { setCircuitPrompt(cmd.value); onNotice?.(parseSpokenCircuit(cmd.value).error ?? 'Updated DC circuit proposal.') }
    else if (cmd.kind === 'doubleC') { if (cValUf>1000)onNotice?.('Cannot double above 2000 microfarads.');else{setCValUf(cValUf*2);onNotice?.('Doubled capacitor value. Time constant doubled.')}}
    else if(cmd.kind === 'scope')onNotice?.('The 50 hertz signal has a period of 20 milliseconds.')
    else if(cmd.kind === 'control')onNotice?.('The response is '+step.regime+'.')
    else if(cmd.kind === 'incline'){onNotice?.('Acceleration is '+incline.accelMs2.toFixed(2)+' meters per second squared.') }
    else if (cmd.kind === 'alias') onNotice?.(`${sigHz} Hz sampled at ${fsHz} Hz aliases to ${aliasHz.toFixed(1)} Hz.`)
    else if (cmd.kind === 'bode') onNotice?.(`Cutoff frequency is ${bode.cutoffHz.toFixed(2)} Hz at ${bode.magDb.toFixed(2)} dB.`)
  }, [voiceText?.id])

  const exportExp = () => {
    const json = serializeExperiment({
      version: 1, simulated: true, title: 'RC & DC Lab',
      parameters: { rOhm: rVal, cMicroF: cValUf, zeta },
      readings: { tauSec: rc1.tauSec, cutoffHz: bode.cutoffHz, aliasHz },
      notes: 'Simulated educational run.',
    })
    const url = URL.createObjectURL(new Blob([json], {type: 'application/json'}))
    const a = document.createElement('a'); a.href = url; a.download = 'jarvis-lab-experiment.json'; a.click()
    URL.revokeObjectURL(url)
    setStatus('Exported versioned simulated experiment JSON.')
  }

  const resistors=parsed.graph?.components.filter(c=>c.kind==='resistor') ?? []
  const selected=resistors.find(r=>r.id===probe) ?? resistors[0]
  const volts=solved?.ok && selected ? measureProbe(solved.nodeVoltages,selected.nodeA,selected.nodeB) : null
  const trace=(curve:typeof rc1.curve)=>curve.map(p=>[2+236*p.t/(rc2.tauSec*5),56-p.v*10].join(',')).join(' ')

  return <div className="lec-studio" data-studio="englab">
    <p className="lec-note" role="status"><strong>{status}</strong></p>
    <div className="lec-grid">
      <div className="lec-card">
        <h3>DC Circuit &amp; Multimeter (MNA Solver)</h3>
        <input type="text" style={{width:'100%'}} value={circuitPrompt} onChange={e => setCircuitPrompt(e.target.value)} aria-label="Spoken circuit description"/>
        {solved?.ok && selected && volts!==null ? <>
          <label className="lec-note">Probe <select aria-label="Probe resistor" value={selected.id} onChange={e=>setProbe(e.target.value)}>
            {resistors.map(r=><option key={r.id}>{r.id}</option>)}
          </select></label>
          <p className="lec-note" data-probe>{selected.nodeA} → {selected.nodeB} · {selected.id}: {volts} V · Reverse: {-volts} V · {(1000*volts/selected.value).toPrecision(4)} mA</p>
        </>
          : <p className="lec-note">{parsed.error || solved?.error}</p>}
        <h3>RC Charging &amp; Bode</h3>
        <div className="lec-bar">
          <label className="lec-note">R (Ω) <input type="number" value={rVal} onChange={e => setRVal(Math.min(1e9,Math.max(10, Number(e.target.value))))}/></label>
          <label className="lec-note">C (μF) <input type="number" value={cValUf} onChange={e => setCValUf(Math.min(2000,Math.max(1, Number(e.target.value))))}/></label>
          <button disabled={cValUf>1000} onClick={() => setCValUf(v => v * 2)}>Double C</button>
          <button onClick={exportExp}>Export Experiment</button>
        </div>
        <p className="lec-note">τ = {rc1.tauSec.toFixed(3)} s · V(τ) = {rc1.atOneTau.toFixed(3)} V (63.2%) · 2C τ = {rc2.tauSec.toFixed(3)} s · fc = {bode.cutoffHz.toFixed(2)} Hz ({bode.magDb.toFixed(2)} dB)</p>
        <p className="lec-note">Solid C · Dashed 2C · Time 0–{(rc2.tauSec*5).toPrecision(3)} s · Voltage 0–5 V</p>
        <svg viewBox="0 0 240 60" style={{width:'100%', height:60, background:'#030b18', borderRadius:6}}>
          <polyline fill="none" stroke="#63f0ff" strokeWidth="2" points={trace(rc1.curve)}/>
          <polyline fill="none" stroke="#ffbe6b" strokeWidth="1.5" strokeDasharray="4 3" points={trace(rc2.curve)}/>
        </svg>
      </div>
      <div className="lec-card">
        <h3>Scope, Aliasing, Control &amp; Incline</h3>
        <p className="lec-note">50 Hz scope: T = {(scope.periodSec * 1000).toFixed(1)} ms · RMS = {scope.rms.toFixed(2)} V · Aliased: {String(scope.aliased)}</p>
        <div className="lec-bar">
          <label className="lec-note">f (Hz) <input type="number" value={sigHz} onChange={e => setSigHz(Number(e.target.value))}/></label>
          <label className="lec-note">fs (Hz) <input type="number" value={fsHz} onChange={e => setFsHz(Math.max(10, Number(e.target.value)))}/></label>
          <span className="lec-note">Alias = {aliasHz.toFixed(1)} Hz</span>
        </div>
        <div className="lec-bar">
          <label className="lec-note">ζ <input type="number" step="0.1" value={zeta} onChange={e => setZeta(Number(e.target.value))}/></label>
          <span className="lec-note">{step.regime} · OS={step.overshootPct !== null ? `${step.overshootPct.toFixed(1)}%` : 'n/a'} · ts={step.settlingSec !== null ? `${step.settlingSec.toFixed(2)}s` : 'n/a'}</span>
        </div>
        <div className="lec-bar">
          <label className="lec-note">Slope ° <input type="number" value={angleDeg} onChange={e => setAngleDeg(Math.min(85, Math.max(0, Number(e.target.value))))}/></label>
          <span className="lec-note">a={incline.accelMs2.toFixed(2)} m/s² · KE={incline.finalKeJ.toFixed(2)} J</span>
        </div>
        <input type="text" style={{width:'100%'}} value={readings} onChange={e => setReadings(e.target.value)} aria-label="Repeated measurements"/>
        <p className="lec-note">{unc.ok ? `Mean=${unc.mean!.toFixed(3)} · s=${unc.stdDev!.toFixed(3)} · u=${unc.uncertainty!.toFixed(3)}` : unc.error}</p>
      </div>
    </div>
  </div>
}
