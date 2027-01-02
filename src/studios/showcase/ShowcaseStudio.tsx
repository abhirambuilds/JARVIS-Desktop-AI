// Prompts 230, 232, 269, 281, 293, 295, 298, 299 & 300 — Live Trilingual, Motion & Co-Pilot Showcase Studio.
import {useMemo, useState} from 'react'
import {DEFAULT_CAPABILITY_MATRIX, type LocaleId} from '../../i18n/contract'
import {MOTION_PRESETS, type MotionPreset} from '../../motion/system'
import {evaluateFrameBudget} from '../../motion/governor'
import {OrbitalLogo} from '../../motion/OrbitalLogo'
import {analyzeChartTable, compareWindowSnapshots, parseCompilerDiagnostic, sanitizeRecordedWorkflow} from './engine'

export function ShowcaseStudio() {
  const [preset, setPreset] = useState<MotionPreset>('full')
  const [p95, setP95] = useState(14)
  const [mode, setMode] = useState<'explain' | 'guide' | 'act'>('explain')
  const [errorSample, setErrorSample] = useState('src/voice.ts(42,5): error TS2345: Argument of type string is not assignable to number')
  const [a11yLarge, setA11yLarge] = useState(false)

  const gov = useMemo(() => evaluateFrameBudget({preset, osReducedMotion: false, p95FrameMs: p95, hidden: false, onBattery: false}), [preset, p95])
  const diag = useMemo(() => parseCompilerDiagnostic(errorSample), [errorSample])
  const chart = useMemo(() => analyzeChartTable([{label: 'Week 1', value: 12}, {label: 'Week 2', value: 18}], 10, '1,200'), [])
  const diff = useMemo(() => compareWindowSnapshots(
    [{key: 'EE-301', value: 'Mon 10:00 · Room 204'}, {key: 'CS-210', value: 'Tue 14:00 · Lab B'}],
    [{key: 'CS-210', value: 'Tue 14:00 · Lab B'}, {key: 'EE-301', value: 'Mon 11:00 · Room 204'}],
  ), [])
  const workflow = useMemo(() => sanitizeRecordedWorkflow([
    {type: 'focus', target: 'Notepad'},
    {type: 'password', target: 'Hidden'},
    {type: 'approval', target: 'OldYes'},
    {type: 'select', target: 'Title'},
  ]), [])

  const resetDemo = () => { setPreset('full'); setP95(14); setMode('explain'); setA11yLarge(false) }

  return <div className="lec-studio" data-studio="showcase" style={a11yLarge ? {fontSize: '1.12em'} : undefined}>
    <div className="lec-bar">
      <OrbitalLogo size={34} speaker={mode === 'act' ? 'jarvis' : 'friday'} state={mode === 'act' ? 'thinking' : 'listening'} reduced={preset === 'reduced'}/>
      <strong>Trilingual, Motion &amp; Co-Pilot Showcase</strong>
      <button onClick={resetDemo}>Reset demo</button>
      <label className="lec-note"><input type="checkbox" checked={a11yLarge} onChange={e => setA11yLarge(e.target.checked)}/> Large captions</label>
    </div>

    <p className="lec-note">Interactive examples · Language defaults, sample windows and simulated frame times. No desktop actions are performed here.</p>
    <div className="lec-grid">
      <div className="lec-card">
        <h3>Language defaults (en-IN / te-IN / ta-IN)</h3>
        {(['en-IN', 'te-IN', 'ta-IN'] as LocaleId[]).map(loc => {
          const c = DEFAULT_CAPABILITY_MATRIX[loc]
          return <p key={loc} className="lec-note"><strong>{loc}:</strong> UI={c.ui} · Fonts={c.fonts} · Grammar={c.commandGrammar} · ASR={c.asr.status} · TTS={c.tts.status} · OCR={c.ocr.status}</p>
        })}
        <h3>Motion Gallery &amp; Frame-Budget Governor</h3>
        <div className="lec-bar">
          {(['full', 'balanced', 'reduced'] as MotionPreset[]).map(p => (
            <button key={p} aria-pressed={preset === p} onClick={() => setPreset(p)}>{p}</button>
          ))}
        </div>
        <label className="lec-note">Simulated P95 frame ms: {p95} <input type="range" min={8} max={60} value={p95} onChange={e => setP95(Number(e.target.value))}/></label>
        <p className="lec-note">Governor: {gov.reason} · {gov.updateHz} Hz · particles={String(gov.tokens.particlesEnabled)} · bloom={String(gov.tokens.bloomEnabled)} (preset fast={MOTION_PRESETS[preset].fastMs} ms)</p>
      </div>

      <div className="lec-card">
        <h3>Explain / Guide / Act &amp; Cross-App Tools</h3>
        <div className="lec-bar">
          {(['explain', 'guide', 'act'] as const).map(m => (
            <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{m.toUpperCase()}</button>
          ))}
        </div>
        <p className="lec-note">Mode={mode.toUpperCase()} — {mode === 'act' ? 'Validates targets, blocks CAPTCHAs/passwords & checks postconditions.' : 'Read-only: zero clicks or keystrokes dispatched.'}</p>
        <input type="text" style={{width: '100%'}} value={errorSample} onChange={e => setErrorSample(e.target.value)} aria-label="Compiler error"/>
        <p className="lec-note">{diag.kind}: {diag.file}:{diag.line} — {diag.proposedHint}</p>
        <p className="lec-note">Chart delta={chart.delta} · truncatedAxis={String(chart.truncatedAxisWarning)} · decimalAmbiguous={String(chart.decimalAmbiguityWarning)}</p>
        <p className="lec-note">Window diff changed: {diff.changed.map(x => `${x.key} (${x.from} → ${x.to})`).join('; ')}</p>
        <p className="lec-note">Workflow sanitizer: kept {workflow.kept.length}, dropped {workflow.droppedCount} sensitive/approval step(s).</p>
      </div>
    </div>
  </div>
}
