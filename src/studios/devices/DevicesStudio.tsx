import {useMemo, useState} from 'react'
import {computeEnergyKwh, encodeReadingQrPayload, validateLightScene} from './engine'

export function DevicesStudio() {
  const [docId, setDocId] = useState('machines-l4')
  const [page, setPage] = useState(12)
  const [powerW, setPowerW] = useState(100)
  const [hours, setHours] = useState(2)
  const qr = useMemo(() => encodeReadingQrPayload({docId, page, ratio: 0.45}), [docId, page])
  const energy = useMemo(() => computeEnergyKwh([{tHours: 0, powerW}, {tHours: hours, powerW}]), [powerW, hours])
  const lightCheck = validateLightScene([{id: 'light.desk', domain: 'light'}, {id: 'lock.front', domain: 'lock'}])

  return <div className="lec-studio" data-studio="devices">
    <p className="lec-note"><strong>SIMULATED LOCAL ADAPTERS</strong> — No network exposure, no physical smart-home writes.</p>
    <div className="lec-grid">
      <div className="lec-card">
        <h3>Continue-Reading QR Payload</h3>
        <div className="lec-bar">
          <input type="text" value={docId} onChange={e => setDocId(e.target.value)} aria-label="Document ID"/>
          <input type="number" min={1} value={page} onChange={e => setPage(Number(e.target.value))} style={{width:64}}/>
        </div>
        <p className="lec-note">{qr.ok ? `Encoded: ${qr.payload}` : qr.error}</p>
        <h3>Study-Light Scene Guard</h3>
        <p className="lec-note">Mixed scene blocked entities: {lightCheck.blocked.join(', ') || 'none'} (lights only).</p>
      </div>
      <div className="lec-card">
        <h3>Electricity-Use Explorer</h3>
        <div className="lec-bar">
          <label className="lec-note">Load (W) <input type="number" value={powerW} onChange={e => setPowerW(Math.max(0, Number(e.target.value)))} style={{width:72}}/></label>
          <label className="lec-note">Hours <input type="number" value={hours} onChange={e => setHours(Math.max(0, Number(e.target.value)))} style={{width:64}}/></label>
        </div>
        <p className="lec-note">Energy = {energy.kWh} kWh across {energy.intervals} interval(s).</p>
      </div>
    </div>
  </div>
}
