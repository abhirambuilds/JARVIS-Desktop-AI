import {useMemo, useState} from 'react'
import {
  addBinarySigned,
  bstDelete,
  bstInorder,
  bstInsert,
  buildTruthTable,
  findGridPath,
  scheduleJobs,
  simulateCache,
  simulateDff,
  simulatePipeline,
  sortRace,
  twosComplement,
  type BstNode,
} from './engine'

export function LogicStudio() {
  const [expr, setExpr] = useState('(A AND B) XOR C')
  const [binA, setBinA] = useState(-5)
  const [binB, setBinB] = useState(127)
  const [quantum, setQuantum] = useState(2)
  const [forwarding, setForwarding] = useState(true)
  const [arrayText, setArrayText] = useState('9, 2, 7, 4, 2, 8, 1')
  const [bstVal, setBstVal] = useState(50)
  const [bstHistory, setBstHistory] = useState<Array<BstNode | null>>([null])

  const truth = useMemo(() => {
    try { return { ok: true as const, rows: buildTruthTable(expr, ['A', 'B', 'C']) } }
    catch (e) { return { ok: false as const, error: (e as Error).message } }
  }, [expr])
  const dff = useMemo(() => simulateDff([1, 0, 1, 1], [1, 0, 0, 0]), [])
  const addRes = useMemo(() => addBinarySigned(binA, binB, 8), [binA, binB])
  const pipe = useMemo(() => simulatePipeline([
    { op: 'LW', rd: 'x1' },
    { op: 'ADD', rd: 'x2', rs1: 'x1', rs2: 'x3' },
  ], forwarding), [forwarding])
  const rowCache = useMemo(() => simulateCache([0, 4, 8, 12, 16, 20, 24, 28], 64, 16, 1), [])
  const colCache = useMemo(() => simulateCache([0, 64, 128, 192, 4, 68, 132, 196], 64, 16, 1), [])
  const sched = useMemo(() => scheduleJobs([{id:'P1',arrival:0,burst:5},{id:'P2',arrival:1,burst:3},{id:'P3',arrival:2,burst:1}], 'rr', quantum), [quantum])
  const race = useMemo(() => sortRace(arrayText.split(',').map(s => Number(s.trim())).filter(Number.isFinite)), [arrayText])
  const path = useMemo(() => findGridPath([[1,5,1],[1,5,1],[1,1,1]], [0,0], [0,2], 'dijkstra'), [])
  const curBst = bstHistory.at(-1) ?? null

  return <div className="lec-studio" data-studio="logic">
    <div className="lec-grid">
      <div className="lec-card">
        <h3>Boolean Logic &amp; Truth Table</h3>
        <input type="text" style={{width:'100%'}} value={expr} onChange={e => setExpr(e.target.value)} aria-label="Boolean expression"/>
        {truth.ok ? <div className="lec-chips">{truth.rows.map((r, i) => <span key={i} className="lec-note">{`A=${+r.inputs.A} B=${+r.inputs.B} C=${+r.inputs.C} → ${+r.out}`}</span>)}</div>
          : <p className="lec-note">{truth.error}</p>}
        <h3>Binary Arithmetic (8-bit Two’s Complement)</h3>
        <div className="lec-bar">
          <input type="number" value={binA} onChange={e => setBinA(Number(e.target.value))} style={{width:72}}/>
          <span>+</span>
          <input type="number" value={binB} onChange={e => setBinB(Number(e.target.value))} style={{width:72}}/>
          <span className="lec-note">{twosComplement(binA, 8)} → sum={addRes.sumSigned} ({addRes.sumBits}) carry={String(addRes.carryOut)} overflow={String(addRes.overflow)}</span>
        </div>
        <h3>DFF Timing &amp; Pipeline</h3>
        <p className="lec-note">DFF Q: {dff.map(s => `c${s.cycle}:${s.q}`).join(' · ')}</p>
        <button aria-pressed={forwarding} onClick={() => setForwarding(v => !v)}>Forwarding: {forwarding ? 'ON' : 'OFF'}</button>
        <span className="lec-note" style={{marginLeft:8}}>LW→ADD cycles={pipe.cycles}, stalls={pipe.stalls}</span>
      </div>
      <div className="lec-card">
        <h3>Cache, Scheduler, Sorting &amp; BST</h3>
        <p className="lec-note">Row-major hits={rowCache.hits}/{rowCache.hits+rowCache.misses} · Col-major hits={colCache.hits}/{colCache.hits+colCache.misses}</p>
        <div className="lec-bar">
          <label className="lec-note">RR Quantum <input type="number" min={1} value={quantum} onChange={e => setQuantum(Number(e.target.value))} style={{width:56}}/></label>
          <span className="lec-note">{sched.ok ? `Avg wait=${sched.avgWait!.toFixed(2)} TA=${sched.avgTurnaround!.toFixed(2)}` : sched.error}</span>
        </div>
        <input type="text" style={{width:'100%'}} value={arrayText} onChange={e => setArrayText(e.target.value)} aria-label="Sort array"/>
        <p className="lec-note">Insertion: cmp={race.insertion.comparisons} w={race.insertion.writes} · Merge: cmp={race.merge.comparisons} w={race.merge.writes}</p>
        <p className="lec-note">Dijkstra weighted path cost={path.cost}, steps={path.path.length}</p>
        <div className="lec-bar">
          <input type="number" value={bstVal} onChange={e => setBstVal(Number(e.target.value))} style={{width:68}}/>
          <button onClick={() => setBstHistory(h => [...h, bstInsert(curBst, bstVal)])}>Insert</button>
          <button onClick={() => setBstHistory(h => [...h, bstDelete(curBst, bstVal)])}>Delete</button>
          <button onClick={() => setBstHistory(h => h.length > 1 ? h.slice(0, -1) : h)}>Undo</button>
          <span className="lec-note">Inorder: [{bstInorder(curBst).join(', ')}]</span>
        </div>
      </div>
    </div>
  </div>
}
