import {useMemo, useState} from 'react'
import {buildAudiencePayload, evalSurfaceGradient, explodeAssembly, exportStaticSvg, jarvisArchitectureDiagram, replayWalkthroughAt} from './engine'

export function SpatialStudio() {
  const arch = useMemo(() => jarvisArchitectureDiagram(), [])
  const [px, setPx] = useState(1)
  const [py, setPy] = useState(2)
  const [explode, setExplode] = useState(0)
  const [blanked, setBlanked] = useState(false)
  const [seek, setSeek] = useState(15)
  const grad = evalSurfaceGradient('paraboloid', px, py)
  const asm = useMemo(() => explodeAssembly([
    {name: 'Rotor', origin: [0, 0, 0]},
    {name: 'Stator', origin: [2, 0, 0]},
    {name: 'EndBell', origin: [-2, 0, 0]},
  ], explode), [explode])
  const events = useMemo(() => [
    {t: 0, kind: 'stroke' as const, payload: 'Drew Microphone box'},
    {t: 10, kind: 'link' as const, payload: 'Connected VoiceGate → Parakeet'},
    {t: 25, kind: 'note' as const, payload: 'Added approval gate note'},
  ], [])
  const shown = replayWalkthroughAt(events, seek)
  const audience = buildAudiencePayload({
    boardObjects: arch.nodes.map(n => n.label), slideTitle: 'JARVIS Voice Flow', blanked,
    presenterNotes: 'PRIVATE: remind panel about Qwen latency', cameraActive: true, privateChat: ['secret'],
  })

  const exportSvg = () => {
    const svg = exportStaticSvg(arch.nodes, arch.edges)
    const url = URL.createObjectURL(new Blob([svg], {type: 'image/svg+xml'}))
    const a = document.createElement('a'); a.href = url; a.download = 'jarvis-architecture.svg'; a.click()
    URL.revokeObjectURL(url)
  }

  return <div className="lec-studio" data-studio="spatial">
    <div className="lec-grid">
      <div className="lec-card">
        <h3>JARVIS Architecture SVG (static, zero scripts)</h3>
        <svg viewBox="0 0 680 210" style={{width:'100%', background:'#030b18', borderRadius:6}}>
          {arch.edges.map(e => {
            const a = arch.nodes.find(n => n.id === e.from)!, b = arch.nodes.find(n => n.id === e.to)!
            return <line key={e.from+e.to} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#63d8ff" strokeWidth={2} strokeDasharray={e.inferred?'5 4':undefined}/>
          })}
          {arch.nodes.map(n => <g key={n.id}>
            <rect x={n.x-68} y={n.y-20} width={136} height={40} rx={6} fill="#0b223d" stroke="#63f0ff"/>
            <text x={n.x} y={n.y+4} textAnchor="middle" fill="#eaf4ff" fontSize={10}>{n.label}</text>
          </g>)}
        </svg>
        <button style={{marginTop:6}} onClick={exportSvg}>Export Static SVG</button>
      </div>
      <div className="lec-card">
        <h3>Gradient, Exploded Assembly, Replay &amp; Audience View</h3>
        <div className="lec-bar">
          <label className="lec-note">x <input type="number" value={px} onChange={e => setPx(Number(e.target.value))} style={{width:52}}/></label>
          <label className="lec-note">y <input type="number" value={py} onChange={e => setPy(Number(e.target.value))} style={{width:52}}/></label>
          <span className="lec-note">f={grad.f.toFixed(2)}, ∇f=({grad.gx.toFixed(2)}, {grad.gy.toFixed(2)})</span>
        </div>
        <label className="lec-note">Explode: {explode.toFixed(1)} <input type="range" min={0} max={2} step={0.2} value={explode} onChange={e => setExplode(Number(e.target.value))}/></label>
        <p className="lec-note">{asm.positions.map(p => `${p.name}(${p.pos[0].toFixed(1)})`).join(' · ')}</p>
        <label className="lec-note">Walkthrough seek: {seek}s <input type="range" min={0} max={30} value={seek} onChange={e => setSeek(Number(e.target.value))}/></label>
        <p className="lec-note">{shown.map(e => `${e.t}s ${e.payload}`).join(' | ')}</p>
        <button onClick={() => setBlanked(b => !b)}>{blanked ? 'Unblank Audience' : 'Blank Audience'}</button>
        <span className="lec-note" style={{marginLeft:8}}>Audience sees {audience.boardObjects.length} item(s), zero presenter notes.</span>
      </div>
    </div>
  </div>
}
