// Batch 3 (121–130) — Interactive Engineering Laboratory engine.
// Real numerical solvers (DC nodal analysis, RC analytic/step, Bode, Radix-2 FFT,
// 2nd-order control response, incline mechanics, Type-A uncertainty). Zero eval/network.

export interface CircuitComponent {
  id: string
  kind: 'voltage' | 'resistor'
  value: number // V or Ohm
  nodeA: string
  nodeB: string
}

export interface CircuitGraph {
  components: CircuitComponent[]
  ground: string
}

/** Prompt 121 — Parse simple spoken ideal DC circuits into editable graph proposals. */
export function parseSpokenCircuit(text: string): { graph?: CircuitGraph; error?: string } {
  const m = /(\d+(?:\.\d+)?)\s*(?:v|volt|volts)\s+source.*?(two|three|\d+)\s+(\d+(?:\.\d+)?)\s*(kilo ?ohm|kohm|k|ohm|ohms)\s+resistors?\s+in\s+(series|parallel)/i.exec(text)
  if (!m) return { error: 'Try: Connect a 9 volt source to two 1 kiloohm resistors in series.' }
  const voltage = Number(m[1])
  const count = m[2].toLowerCase() === 'two' ? 2 : m[2].toLowerCase() === 'three' ? 3 : Number(m[2])
  if (!Number.isInteger(count) || count < 1 || count > 6) return { error: 'Use 1 to 6 resistors.' }
  const scale = /k/i.test(m[4]) ? 1000 : 1
  const rVal = Number(m[3]) * scale
  const mode = m[5].toLowerCase()
  const components: CircuitComponent[] = [{ id: 'V1', kind: 'voltage', value: voltage, nodeA: 'n1', nodeB: 'gnd' }]
  if (mode === 'series') {
    for (let i = 0; i < count; i++) {
      components.push({
        id: `R${i + 1}`, kind: 'resistor', value: rVal,
        nodeA: `n${i + 1}`, nodeB: i + 1 === count ? 'gnd' : `n${i + 2}`,
      })
    }
  } else {
    for (let i = 0; i < count; i++) {
      components.push({ id: `R${i + 1}`, kind: 'resistor', value: rVal, nodeA: 'n1', nodeB: 'gnd' })
    }
  }
  return { graph: { components, ground: 'gnd' } }
}

/** Prompt 122 — Modified Nodal Analysis (MNA) for ideal linear DC resistor + voltage source networks. */
export function solveDcCircuit(graph: CircuitGraph): {
  ok: boolean
  nodeVoltages: Record<string, number>
  componentPower: Record<string, number>
  error?: string
} {
  const nodes = [...new Set(graph.components.flatMap(c => [c.nodeA, c.nodeB]))].filter(n => n !== graph.ground)
  const vSources = graph.components.filter(c => c.kind === 'voltage')
  const n = nodes.length
  const m = vSources.length
  const size = n + m
  if (!size) return { ok: false, nodeVoltages: {}, componentPower: {}, error: 'Circuit has no non-ground nodes.' }

  const A = Array.from({ length: size }, () => new Array(size).fill(0))
  const b = new Array(size).fill(0)
  const idx = (node: string) => nodes.indexOf(node)

  for (const c of graph.components) {
    if (c.kind === 'resistor') {
      if (!Number.isFinite(c.value) || c.value <= 0) return { ok: false, nodeVoltages: {}, componentPower: {}, error: `Invalid resistance on ${c.id}.` }
      const g = 1 / c.value
      const ia = idx(c.nodeA), ib = idx(c.nodeB)
      if (ia >= 0) A[ia][ia] += g
      if (ib >= 0) A[ib][ib] += g
      if (ia >= 0 && ib >= 0) { A[ia][ib] -= g; A[ib][ia] -= g }
    }
  }
  vSources.forEach((vs, k) => {
    const row = n + k
    const ia = idx(vs.nodeA), ib = idx(vs.nodeB)
    if (ia >= 0) { A[ia][row] += 1; A[row][ia] += 1 }
    if (ib >= 0) { A[ib][row] -= 1; A[row][ib] -= 1 }
    b[row] = vs.value
  })

  // Gaussian elimination with partial pivoting
  for (let col = 0; col < size; col++) {
    let pivot = col
    for (let r = col + 1; r < size; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r
    if (Math.abs(A[pivot][col]) < 1e-12) return { ok: false, nodeVoltages: {}, componentPower: {}, error: 'Singular or floating circuit — check ground connection.' }
    if (pivot !== col) { [A[col], A[pivot]] = [A[pivot], A[col]]; [b[col], b[pivot]] = [b[pivot], b[col]] }
    for (let r = col + 1; r < size; r++) {
      const f = A[r][col] / A[col][col]
      for (let c = col; c < size; c++) A[r][c] -= f * A[col][c]
      b[r] -= f * b[col]
    }
  }
  const x = new Array(size).fill(0)
  for (let i = size - 1; i >= 0; i--) {
    let sum = b[i]
    for (let c = i + 1; c < size; c++) sum -= A[i][c] * x[c]
    x[i] = sum / A[i][i]
  }
  const nodeVoltages: Record<string, number> = { [graph.ground]: 0 }
  nodes.forEach((name, i) => { nodeVoltages[name] = Number(x[i].toPrecision(9)) })
  const componentPower: Record<string, number> = {}
  for (const c of graph.components) {
    const v = (nodeVoltages[c.nodeA] ?? 0) - (nodeVoltages[c.nodeB] ?? 0)
    if (c.kind === 'resistor') componentPower[c.id] = Number(((v * v) / c.value).toPrecision(6))
  }
  return { ok: true, nodeVoltages, componentPower }
}

export function measureProbe(voltages: Record<string, number>, plusNode: string, minusNode: string): number | null {
  if (!(plusNode in voltages) || !(minusNode in voltages)) return null
  return Number((voltages[plusNode] - voltages[minusNode]).toPrecision(9))
}

/** Prompt 123 — Synthetic oscilloscope trace with Nyquist aliasing flag. */
export function sampleSineWave(freqHz: number, ampV: number, phaseRad: number, sampleRateHz: number, durationSec: number): {
  samples: Array<{ t: number; v: number }>
  periodSec: number
  rms: number
  aliased: boolean
} {
  const count = Math.max(2, Math.min(2048, Math.floor(sampleRateHz * durationSec)))
  const samples = Array.from({ length: count }, (_, i) => {
    const t = i / sampleRateHz
    return { t, v: ampV * Math.sin(2 * Math.PI * freqHz * t + phaseRad) }
  })
  return {
    samples,
    periodSec: freqHz > 0 ? 1 / freqHz : Infinity,
    rms: ampV / Math.SQRT2,
    aliased: sampleRateHz <= 2 * freqHz,
  }
}

/** Prompt 124 — Ideal RC charging/discharging curve & comparison. */
export function rcCurve(rOhm: number, cFarad: number, vFinal: number, charging = true, points = 60): {
  tauSec: number
  curve: Array<{ t: number; v: number }>
  atOneTau: number
} {
  const tauSec = rOhm * cFarad
  const maxT = tauSec * 5
  const curve = Array.from({ length: points }, (_, i) => {
    const t = (i / (points - 1)) * maxT
    const frac = 1 - Math.exp(-t / tauSec)
    return { t, v: charging ? vFinal * frac : vFinal * Math.exp(-t / tauSec) }
  })
  const atOneTau = charging ? vFinal * (1 - Math.exp(-1)) : vFinal * Math.exp(-1)
  return { tauSec, curve, atOneTau }
}

/** Prompt 125 — First-order RC Bode magnitude (dB) and phase (deg). */
export function bodePoint(freqHz: number, rOhm: number, cFarad: number, kind: 'lowpass' | 'highpass' = 'lowpass'): {
  cutoffHz: number
  magDb: number
  phaseDeg: number
} {
  const cutoffHz = 1 / (2 * Math.PI * rOhm * cFarad)
  const ratio = freqHz / cutoffHz
  if (kind === 'lowpass') {
    const mag = 1 / Math.sqrt(1 + ratio * ratio)
    return { cutoffHz, magDb: 20 * Math.log10(mag), phaseDeg: (-Math.atan(ratio) * 180) / Math.PI }
  }
  const mag = ratio / Math.sqrt(1 + ratio * ratio)
  return { cutoffHz, magDb: 20 * Math.log10(Math.max(mag, 1e-12)), phaseDeg: ((Math.atan(1 / Math.max(ratio, 1e-12))) * 180) / Math.PI }
}

/** Prompt 126 — Real DFT/alias peak calculation (shows 900 Hz @ 1 kHz → 100 Hz alias). */
export function aliasedFrequency(signalHz: number, sampleRateHz: number): number {
  const nyquist = sampleRateHz / 2
  const folded = Math.abs(signalHz % sampleRateHz)
  return folded > nyquist ? sampleRateHz - folded : folded
}

export function computeOneSidedSpectrum(signal: number[], sampleRateHz: number, window: 'rect' | 'hann' = 'hann'): {
  bins: Array<{ freqHz: number; mag: number }>
  peakFreqHz: number
} {
  const N = signal.length
  const w = signal.map((v, n) => window === 'hann' ? v * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / Math.max(1, N - 1))) : v)
  const half = Math.floor(N / 2)
  const bins: Array<{ freqHz: number; mag: number }> = []
  let peakFreqHz = 0, peakMag = -1
  for (let k = 0; k <= half; k++) {
    let re = 0, im = 0
    for (let n = 0; n < N; n++) {
      const ang = (2 * Math.PI * k * n) / N
      re += w[n] * Math.cos(ang)
      im -= w[n] * Math.sin(ang)
    }
    const mag = (Math.hypot(re, im) * 2) / N
    const freqHz = (k * sampleRateHz) / N
    bins.push({ freqHz, mag })
    if (k > 0 && mag > peakMag) { peakMag = mag; peakFreqHz = freqHz }
  }
  return { bins, peakFreqHz }
}

/** Prompt 127 — Bounded second-order step response (never fakes settling time when unstable). */
export function secondOrderStep(zeta: number, wn: number): {
  regime: 'unstable' | 'undamped' | 'underdamped' | 'critical' | 'overdamped'
  overshootPct: number | null
  settlingSec: number | null
  curve: Array<{ t: number; y: number }>
} {
  if (!Number.isFinite(zeta) || !Number.isFinite(wn) || wn <= 0) throw new RangeError('Use finite damping and a positive natural frequency.')
  if (zeta < 0) return { regime: 'unstable', overshootPct: null, settlingSec: null, curve: [] }
  if (zeta === 0) return { regime: 'undamped', overshootPct: 100, settlingSec: null, curve: [] }
  const overshootPct = zeta < 1 ? 100 * Math.exp((-zeta * Math.PI) / Math.sqrt(1 - zeta * zeta)) : 0
  const regime = zeta < 1 ? 'underdamped' : zeta === 1 ? 'critical' : 'overdamped'
  const wd = wn * Math.sqrt(Math.max(0, 1 - zeta * zeta))
  const factor = zeta + Math.sqrt(Math.max(0, zeta * zeta - 1))
  const response = (t:number) => {
    if (zeta < 1) return 1 - Math.exp(-zeta * wn * t) * (Math.cos(wd*t) + zeta*wn/wd * Math.sin(wd*t))
    if (zeta === 1) return 1 - Math.exp(-wn*t) * (1 + wn*t)
    const slow = wn / factor, fast = wn * factor
    return 1 - (fast*Math.exp(-slow*t) - slow*Math.exp(-fast*t)) / (fast-slow)
  }
  // Start at the last extremum outside the 2% band. The next crossing
  // of the final value bounds the monotone part that enters the band.
  const n = wd ? Math.max(0,Math.ceil(Math.log(50)*wd/(Math.PI*zeta*wn))-1) : 0
  let lo = wd ? n*Math.PI/wd : 0
  let hi = wd ? ((n+1)*Math.PI - Math.acos(zeta))/wd : 8*factor/wn
  for(let k=0;k<56;k++) {
    const mid=(lo+hi)/2
    if(Math.abs(response(mid)-1) > 0.02) lo=mid
    else hi=mid
  }
  const settlingSec = hi
  const curve = Array.from({length:40},(_,i)=>{
    const t = (i/39)*settlingSec*1.4
    return {t, y:response(t)}
  })
  return { regime, overshootPct, settlingSec, curve }
}

/** Prompt 128 — Inclined plane mechanics with static friction & energy accounting. */
export function inclinePhysics(massKg: number, angleDeg: number, muStatic: number, muKinetic: number, heightM: number, g = 9.81): {
  slides: boolean
  accelMs2: number
  finalSpeedMs: number
  initialPeJ: number
  finalKeJ: number
  dissipatedJ: number
} {
  const theta = (angleDeg * Math.PI) / 180
  const fgParallel = massKg * g * Math.sin(theta)
  const normal = massKg * g * Math.cos(theta)
  const maxStatic = muStatic * normal
  const initialPeJ = massKg * g * heightM
  if (fgParallel <= maxStatic) {
    return { slides: false, accelMs2: 0, finalSpeedMs: 0, initialPeJ, finalKeJ: 0, dissipatedJ: 0 }
  }
  const fKin = muKinetic * normal
  const accelMs2 = Math.max(0, (fgParallel - fKin) / massKg)
  const dist = heightM / Math.max(Math.sin(theta), 1e-6)
  const finalKeJ = Math.max(0, initialPeJ - fKin * dist)
  const finalSpeedMs = Math.sqrt((2 * finalKeJ) / Math.max(massKg, 1e-6))
  return { slides: true, accelMs2, finalSpeedMs, initialPeJ, finalKeJ, dissipatedJ: fKin * dist }
}

/** Prompt 129 — Type-A measurement uncertainty notebook (rejects mixed dimensions / small n). */
export function computeUncertainty(values: number[], units: string[], resolution = 0): {
  ok: boolean
  mean?: number
  stdDev?: number
  uncertainty?: number
  smallSampleWarning?: boolean
  error?: string
} {
  if (new Set(units.map(u => u.toLowerCase())).size > 1) return { ok: false, error: 'Mixed units rejected.' }
  if (values.length < 2 || values.some(v => !Number.isFinite(v))) return { ok: false, error: 'Need at least 2 valid numeric readings.' }
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (values.length - 1)
  const stdDev = Math.sqrt(variance)
  const typeA = stdDev / Math.sqrt(values.length)
  const typeB = resolution > 0 ? resolution / Math.sqrt(12) : 0
  return {
    ok: true, mean, stdDev,
    uncertainty: Math.hypot(typeA, typeB),
    smallSampleWarning: values.length < 5,
  }
}

/** Prompt 130 — Versioned replayable lab record (rejects script-like payloads, marks simulated). */
export interface LabExperiment {
  version: 1
  simulated: true
  title: string
  parameters: Record<string, number | string>
  readings: Record<string, number>
  notes: string
}

export function serializeExperiment(exp: LabExperiment): string {
  return JSON.stringify(exp, null, 2)
}

export function loadExperiment(raw: string): { ok: boolean; exp?: LabExperiment; error?: string } {
  try {
    if (/<script|javascript:|eval\(/i.test(raw)) return { ok: false, error: 'Executable content rejected.' }
    const obj = JSON.parse(raw)
    if (obj?.version !== 1 || obj.simulated !== true || typeof obj.title !== 'string') {
      return { ok: false, error: 'Invalid experiment schema.' }
    }
    return { ok: true, exp: obj as LabExperiment }
  } catch {
    return { ok: false, error: 'Malformed JSON.' }
  }
}

export function parseEngLabVoice(text: string): { kind: string; value?: string } | null {
  const c = text.toLowerCase().replace(/[.,!?]+$/g, '').trim()
  if (/connect .+ resistor/.test(c)) return { kind: 'circuit', value: text }
  if (/double the capacitor/.test(c)) return { kind: 'doubleC' }
  if (/bode|low[- ]pass/.test(c)) return { kind: 'bode' }
  if (/50 hertz|oscilloscope/.test(c)) return { kind: 'scope' }
  if (/lower frequency|alias/.test(c)) return { kind: 'alias' }
  if (/overshoot|damping/.test(c)) return { kind: 'control' }
  if (/free[- ]body|block sliding|slope/.test(c)) return { kind: 'incline' }
  return null
}
