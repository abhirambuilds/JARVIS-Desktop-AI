// Safe constrained arithmetic, linear algebra, and SI dimensional analysis (no eval/Function).

export type DimVec = [number, number, number, number, number] // [M, L, T, I, K]

export interface Qty {
  value: number
  dim: DimVec
}

interface UnitDef {
  scale: number
  dim: DimVec
  symbol: string
}

const ZERO_DIM: DimVec = [0, 0, 0, 0, 0]

const BASE_UNITS: Record<string, { scale: number; dim: DimVec; symbol: string; allowPrefix?: boolean }> = {
  m: { scale: 1, dim: [0, 1, 0, 0, 0], symbol: 'm', allowPrefix: true },
  s: { scale: 1, dim: [0, 0, 1, 0, 0], symbol: 's', allowPrefix: true },
  g: { scale: 1e-3, dim: [1, 0, 0, 0, 0], symbol: 'kg', allowPrefix: true },
  A: { scale: 1, dim: [0, 0, 0, 1, 0], symbol: 'A', allowPrefix: true },
  K: { scale: 1, dim: [0, 0, 0, 0, 1], symbol: 'K', allowPrefix: true },
  V: { scale: 1, dim: [1, 2, -3, -1, 0], symbol: 'V', allowPrefix: true },
  ohm: { scale: 1, dim: [1, 2, -3, -2, 0], symbol: 'Ω', allowPrefix: true },
  ohms: { scale: 1, dim: [1, 2, -3, -2, 0], symbol: 'Ω', allowPrefix: true },
  'Ω': { scale: 1, dim: [1, 2, -3, -2, 0], symbol: 'Ω', allowPrefix: true },
  F: { scale: 1, dim: [-1, -2, 4, 2, 0], symbol: 'F', allowPrefix: true },
  H: { scale: 1, dim: [1, 2, -2, -2, 0], symbol: 'H', allowPrefix: true },
  C: { scale: 1, dim: [0, 0, 1, 1, 0], symbol: 'C', allowPrefix: true },
  W: { scale: 1, dim: [1, 2, -3, 0, 0], symbol: 'W', allowPrefix: true },
  J: { scale: 1, dim: [1, 2, -2, 0, 0], symbol: 'J', allowPrefix: true },
  N: { scale: 1, dim: [1, 1, -2, 0, 0], symbol: 'N', allowPrefix: true },
  Pa: { scale: 1, dim: [1, -1, -2, 0, 0], symbol: 'Pa', allowPrefix: true },
  Hz: { scale: 1, dim: [0, 0, -1, 0, 0], symbol: 'Hz', allowPrefix: true },
  min: { scale: 60, dim: [0, 0, 1, 0, 0], symbol: 's' },
  h: { scale: 3600, dim: [0, 0, 1, 0, 0], symbol: 's' },
  hr: { scale: 3600, dim: [0, 0, 1, 0, 0], symbol: 's' },
  deg: { scale: 1, dim: ZERO_DIM, symbol: 'deg' },
  rad: { scale: 1, dim: ZERO_DIM, symbol: 'rad' },
}

const SI_PREFIXES: Array<[string, number]> = [
  ['p', 1e-12],
  ['n', 1e-9],
  ['u', 1e-6],
  ['μ', 1e-6],
  ['µ', 1e-6],
  ['m', 1e-3],
  ['c', 1e-2],
  ['d', 1e-1],
  ['k', 1e3],
  ['M', 1e6],
  ['G', 1e9],
]

const PREFERRED_UNITS: Array<{ dim: string; units: Array<[string, number]> }> = [
  { dim: '0,0,0,1,0', units: [['A', 1], ['mA', 1e-3], ['μA', 1e-6], ['nA', 1e-9]] },
  { dim: '1,2,-3,-1,0', units: [['kV', 1e3], ['V', 1], ['mV', 1e-3], ['μV', 1e-6]] },
  { dim: '1,2,-3,-2,0', units: [['MΩ', 1e6], ['kΩ', 1e3], ['Ω', 1], ['mΩ', 1e-3]] },
  { dim: '-1,-2,4,2,0', units: [['F', 1], ['mF', 1e-3], ['μF', 1e-6], ['nF', 1e-9], ['pF', 1e-12]] },
  { dim: '1,2,-2,-2,0', units: [['H', 1], ['mH', 1e-3], ['μH', 1e-6], ['nH', 1e-9]] },
  { dim: '0,0,1,1,0', units: [['C', 1], ['mC', 1e-3], ['μC', 1e-6], ['nC', 1e-9]] },
  { dim: '1,2,-3,0,0', units: [['MW', 1e6], ['kW', 1e3], ['W', 1], ['mW', 1e-3]] },
  { dim: '1,2,-2,0,0', units: [['MJ', 1e6], ['kJ', 1e3], ['J', 1], ['mJ', 1e-3]] },
  { dim: '1,1,-2,0,0', units: [['kN', 1e3], ['N', 1], ['mN', 1e-3]] },
  { dim: '1,-1,-2,0,0', units: [['MPa', 1e6], ['kPa', 1e3], ['Pa', 1]] },
  { dim: '0,0,-1,0,0', units: [['GHz', 1e9], ['MHz', 1e6], ['kHz', 1e3], ['Hz', 1]] },
  { dim: '0,0,1,0,0', units: [['s', 1], ['ms', 1e-3], ['μs', 1e-6], ['ns', 1e-9]] },
  { dim: '0,1,0,0,0', units: [['km', 1e3], ['m', 1], ['cm', 1e-2], ['mm', 1e-3]] },
  { dim: '1,0,0,0,0', units: [['kg', 1], ['g', 1e-3], ['mg', 1e-6]] },
  { dim: '0,1,-1,0,0', units: [['m/s', 1]] },
  { dim: '0,1,-2,0,0', units: [['m/s^2', 1]] },
]

export function sameDim(a: DimVec, b: DimVec): boolean {
  return a.every((v, i) => v === b[i])
}

export function dimKey(d: DimVec): string {
  return d.join(',')
}

export function lookupUnit(raw: string): UnitDef | null {
  const token = raw.trim().replace(/°/g, '')
  if (!token) return null
  if (token === 'kg') return { scale: 1, dim: [1, 0, 0, 0, 0], symbol: 'kg' }
  if (BASE_UNITS[token]) {
    const b = BASE_UNITS[token]
    return { scale: b.scale, dim: [...b.dim] as DimVec, symbol: b.symbol }
  }
  if (token.includes('/')) {
    const parts = token.split('/')
    if (parts.length !== 2) return null
    const num = lookupUnit(parts[0])
    const den = lookupUnit(parts[1])
    if (!num || !den) return null
    return {
      scale: num.scale / den.scale,
      dim: num.dim.map((v, i) => v - den.dim[i]) as DimVec,
      symbol: token,
    }
  }
  const pow = /^([a-zA-ZμµΩ]+)\^(-?\d+)$/.exec(token)
  if (pow) {
    const base = lookupUnit(pow[1])
    const exp = Number(pow[2])
    if (!base || Math.abs(exp) > 4) return null
    return {
      scale: Math.pow(base.scale, exp),
      dim: base.dim.map(v => v * exp) as DimVec,
      symbol: token,
    }
  }
  for (const [prefix, factor] of SI_PREFIXES) {
    if (token.startsWith(prefix) && token.length > prefix.length) {
      const rest = token.slice(prefix.length)
      const base = BASE_UNITS[rest]
      if (base && base.allowPrefix) {
        return { scale: base.scale * factor, dim: [...base.dim] as DimVec, symbol: token }
      }
    }
  }
  const lower = token.toLowerCase()
  const aliases: Record<string, string> = {
    volt: 'V', volts: 'V',
    amp: 'A', amps: 'A', ampere: 'A', amperes: 'A',
    watt: 'W', watts: 'W',
    joule: 'J', joules: 'J',
    newton: 'N', newtons: 'N',
    farad: 'F', farads: 'F',
    henry: 'H', henries: 'H',
    coulomb: 'C', coulombs: 'C',
    hertz: 'Hz',
    pascal: 'Pa', pascals: 'Pa',
    sec: 's', secs: 's', second: 's', seconds: 's',
    meter: 'm', meters: 'm', metre: 'm', metres: 'm',
    kelvin: 'K', kelvins: 'K',
    uf: 'μF', mf: 'mF', nf: 'nF', pf: 'pF',
    ma: 'mA', ua: 'μA', mv: 'mV', kv: 'kV',
    kohm: 'kΩ', mohm: 'MΩ',
    ms: 'ms', us: 'μs', ns: 'ns',
    kw: 'kW', mw: 'MW', kj: 'kJ', kpa: 'kPa', mpa: 'MPa',
    khz: 'kHz', mhz: 'MHz', ghz: 'GHz',
  }
  if (aliases[lower]) return lookupUnit(aliases[lower])
  return null
}

export function formatDim(dim: DimVec): string {
  const names = ['M', 'L', 'T', 'I', 'K']
  const parts: string[] = []
  for (let i = 0; i < 5; i++) {
    if (dim[i] === 0) continue
    parts.push(dim[i] === 1 ? names[i] : `${names[i]}^${dim[i]}`)
  }
  return parts.length ? parts.join('·') : 'dimensionless'
}

export function formatQty(q: Qty, preferredUnit?: string): string {
  if (!Number.isFinite(q.value)) return 'undefined'
  if (preferredUnit) {
    const target = lookupUnit(preferredUnit)
    if (target && sameDim(q.dim, target.dim)) {
      const scaled = q.value / target.scale
      return `${Number(scaled.toPrecision(6))} ${target.symbol}`
    }
  }
  const abs = Math.abs(q.value)
  const group = PREFERRED_UNITS.find(p => p.dim === dimKey(q.dim))
  if (group) {
    if (abs === 0) return `0 ${group.units[0][0]}`
    for (const [sym, factor] of group.units) {
      const scaled = abs / factor
      if (scaled >= 1 && scaled < 1000) {
        return `${Number((q.value / factor).toPrecision(6))} ${sym}`
      }
    }
    const last = group.units[group.units.length - 1]
    return `${Number((q.value / last[1]).toPrecision(6))} ${last[0]}`
  }
  const val = abs === 0 ? '0' : String(Number(q.value.toPrecision(6)))
  const d = formatDim(q.dim)
  return d === 'dimensionless' ? val : `${val} [${d}]`
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'unit'; raw: string }
  | { type: 'op'; value: string }

function tokenizeExpr(raw: string): Token[] {
  const src = raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/\u00b2/g, '^2')
    .replace(/\u00b3/g, '^3')
    .replace(/\s+/g, ' ')
    .trim()
  if (!src || src.length > 160) throw Error('Expression is empty or too long.')
  if (/[;{}[\]`$\\'"=<>!&|]/.test(src)) throw Error('Unsupported or unsafe character in expression.')

  const tokens: Token[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (ch === ' ') { i++; continue }
    if ('+-*/^()'.includes(ch)) {
      tokens.push({ type: 'op', value: ch })
      i++
      continue
    }
    if (/[0-9.]/.test(ch)) {
      const m = /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(src.slice(i))
      if (!m) throw Error(`Invalid number near "${src.slice(i, i + 10)}".`)
      const value = Number(m[0])
      if (!Number.isFinite(value)) throw Error('Number out of range.')
      tokens.push({ type: 'num', value })
      i += m[0].length
      continue
    }
    if (/[a-zA-ZμµΩ]/.test(ch)) {
      const m = /^[a-zA-ZμµΩ]+(?:\/[a-zA-ZμµΩ]+(?:\^-?\d+)?)?/.exec(src.slice(i))
      if (!m) throw Error(`Invalid symbol near "${src.slice(i, i + 10)}".`)
      const word = m[0]
      if (!lookupUnit(word) && !['pi', 'sqrt', 'sin', 'cos', 'tan', 'ln', 'log', 'exp'].includes(word.toLowerCase())) {
        throw Error(`Unknown unit or symbol "${word}".`)
      }
      tokens.push({ type: 'unit', raw: word })
      i += word.length
      continue
    }
    throw Error(`Unsupported token "${ch}".`)
  }
  return tokens
}

export interface EvalResult {
  ok: boolean
  quantity?: Qty
  formatted?: string
  si?: string
  dimension?: string
  steps: string[]
  error?: string
}

export function evaluateWithUnits(raw: string, targetUnit?: string): EvalResult {
  const steps: string[] = []
  let tokens: Token[]
  try {
    tokens = tokenizeExpr(raw)
  } catch (err) {
    return { ok: false, steps, error: err instanceof Error ? err.message : 'Invalid expression.' }
  }
  let pos = 0
  let depth = 0
  const peek = () => tokens[pos]
  const next = () => tokens[pos++]

  function parseAdd(): Qty {
    let left = parseMul()
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (next() as { value: string }).value
      const right = parseMul()
      if (!sameDim(left.dim, right.dim)) {
        throw Error(`Incompatible units for "${op}": [${formatDim(left.dim)}] vs [${formatDim(right.dim)}].`)
      }
      left = { value: op === '+' ? left.value + right.value : left.value - right.value, dim: left.dim }
    }
    return left
  }

  function parseMul(): Qty {
    let left = parsePow()
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[*/]$/)) {
      const op = (next() as { value: string }).value
      const right = parsePow()
      if (op === '*') {
        left = { value: left.value * right.value, dim: left.dim.map((v, i) => v + right.dim[i]) as DimVec }
      } else {
        if (Math.abs(right.value) === 0) throw Error('Division by zero.')
        left = { value: left.value / right.value, dim: left.dim.map((v, i) => v - right.dim[i]) as DimVec }
      }
    }
    return left
  }

  function parsePow(): Qty {
    const base = parseUnary()
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      next()
      const exp = parseUnary()
      if (!sameDim(exp.dim, ZERO_DIM)) throw Error('Exponent must be dimensionless.')
      if (Math.abs(exp.value) > 12 || (!Number.isInteger(exp.value) && base.dim.some(v => v !== 0))) {
        throw Error('Exponent out of bounded range for dimensional analysis.')
      }
      return {
        value: Math.pow(base.value, exp.value),
        dim: base.dim.map(v => Math.round(v * exp.value)) as DimVec,
      }
    }
    return base
  }

  function parseUnary(): Qty {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
      next()
      return parseUnary()
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      next()
      const q = parseUnary()
      return { value: -q.value, dim: q.dim }
    }
    return parsePrimary()
  }

  function parsePrimary(): Qty {
    const t = peek()
    if (!t) throw Error('Unexpected end of expression.')
    if (t.type === 'op' && t.value === '(') {
      if (++depth > 10) throw Error('Parentheses nested too deeply.')
      next()
      const inner = parseAdd()
      depth--
      const close = next()
      if (!close || close.type !== 'op' || close.value !== ')') throw Error('Missing closing parenthesis.')
      if (peek()?.type === 'unit') {
        const u = lookupUnit((next() as { raw: string }).raw)
        if (!u) throw Error('Invalid trailing unit.')
        return { value: inner.value * u.scale, dim: inner.dim.map((v, i) => v + u.dim[i]) as DimVec }
      }
      return inner
    }
    if (t.type === 'num') {
      next()
      let q: Qty = { value: t.value, dim: [...ZERO_DIM] as DimVec }
      if (peek()?.type === 'unit') {
        const uTok = next() as { raw: string }
        const u = lookupUnit(uTok.raw)
        if (!u) throw Error(`Unknown unit "${uTok.raw}".`)
        q = { value: q.value * u.scale, dim: [...u.dim] as DimVec }
        steps.push(`Convert ${t.value} ${uTok.raw} → ${Number(q.value.toPrecision(6))} SI [${formatDim(q.dim)}]`)
      }
      return q
    }
    if (t.type === 'unit') {
      next()
      const low = t.raw.toLowerCase()
      if (low === 'pi') return { value: Math.PI, dim: [...ZERO_DIM] as DimVec }
      if (['sqrt', 'sin', 'cos', 'tan', 'ln', 'log', 'exp'].includes(low)) {
        const open = next()
        if (!open || open.type !== 'op' || open.value !== '(') throw Error(`Expected "(" after ${t.raw}.`)
        const arg = parseAdd()
        const close = next()
        if (!close || close.type !== 'op' || close.value !== ')') throw Error(`Expected ")" after ${t.raw}.`)
        if (low === 'sqrt') {
          if (arg.value < 0) throw Error('Square root of negative real value.')
          if (arg.dim.some(v => v % 2 !== 0)) throw Error('Cannot take square root of odd physical dimension.')
          return { value: Math.sqrt(arg.value), dim: arg.dim.map(v => v / 2) as DimVec }
        }
        if (!sameDim(arg.dim, ZERO_DIM)) throw Error(`${t.raw}() requires a dimensionless argument.`)
        const fn: Record<string, (x: number) => number> = {
          sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, exp: Math.exp,
        }
        return { value: fn[low](arg.value), dim: [...ZERO_DIM] as DimVec }
      }
      const u = lookupUnit(t.raw)
      if (!u) throw Error(`Unknown unit "${t.raw}".`)
      return { value: u.scale, dim: [...u.dim] as DimVec }
    }
    throw Error('Unexpected syntax.')
  }

  try {
    const qty = parseAdd()
    if (pos !== tokens.length) throw Error('Unexpected trailing tokens.')
    if (!Number.isFinite(qty.value)) throw Error('Result is undefined or infinite.')
    if (targetUnit) {
      const target = lookupUnit(targetUnit)
      if (!target) return { ok: false, steps, error: `Unknown target unit "${targetUnit}".` }
      if (!sameDim(qty.dim, target.dim)) {
        return {
          ok: false,
          steps,
          error: `Result dimension [${formatDim(qty.dim)}] does not match target unit ${targetUnit} [${formatDim(target.dim)}].`,
        }
      }
    }
    const formatted = formatQty(qty, targetUnit)
    steps.push(`Result: ${formatted}`)
    return {
      ok: true,
      quantity: qty,
      formatted,
      si: `${Number(qty.value.toPrecision(8))} [${formatDim(qty.dim)}]`,
      dimension: formatDim(qty.dim),
      steps,
    }
  } catch (err) {
    return { ok: false, steps, error: err instanceof Error ? err.message : 'Calculation failed.' }
  }
}

export interface AnswerCheck {
  correct: boolean
  reason: string
  expected: string
  actual?: string
  relativeError?: number
}

export function checkLearnerAnswer(learner: string, expected: string, tolerance = 0.02): AnswerCheck {
  const expRes = evaluateWithUnits(expected)
  if (!expRes.ok || !expRes.quantity) {
    return { correct: false, reason: `Reference expression invalid: ${expRes.error}`, expected }
  }
  const gotRes = evaluateWithUnits(learner)
  if (!gotRes.ok || !gotRes.quantity) {
    return { correct: false, reason: gotRes.error || 'Could not parse your answer.', expected: expRes.formatted || expected }
  }
  if (!sameDim(expRes.quantity.dim, gotRes.quantity.dim)) {
    return {
      correct: false,
      reason: `Unit mismatch: expected [${formatDim(expRes.quantity.dim)}] (${expRes.formatted}), got [${formatDim(gotRes.quantity.dim)}] (${gotRes.formatted}).`,
      expected: expRes.formatted || expected,
      actual: gotRes.formatted,
    }
  }
  const ev = expRes.quantity.value
  const gv = gotRes.quantity.value
  const denom = Math.max(Math.abs(ev), 1e-12)
  const relErr = Math.abs(ev - gv) / denom
  const absMatch = Math.abs(ev) < 1e-12 && Math.abs(gv) < 1e-9
  const correct = absMatch || relErr <= tolerance
  return {
    correct,
    reason: correct
      ? `Checked: ${gotRes.formatted} matches ${expRes.formatted} within ${(tolerance * 100).toFixed(1)}% tolerance.`
      : `Value mismatch: got ${gotRes.formatted}, expected ${expRes.formatted} (${(relErr * 100).toFixed(2)}% off).`,
    expected: expRes.formatted || expected,
    actual: gotRes.formatted,
    relativeError: relErr,
  }
}

/** Solve simple linear equations a*x + b = c safely without eval. */
export function solveLinearX(equation: string): { ok: boolean; value?: number; error?: string } {
  const clean = equation.replace(/\s+/g, '').replace(/−/g, '-')
  const m = /^([+-]?\d*(?:\.\d+)?)\*?x([+-]\d+(?:\.\d+)?)?=([+-]?\d+(?:\.\d+)?)$/i.exec(clean)
  if (!m) return { ok: false, error: 'Enter a simple linear equation like 2*x + 4 = 10.' }
  const aRaw = m[1]
  const a = aRaw === '' || aRaw === '+' ? 1 : aRaw === '-' ? -1 : Number(aRaw)
  const b = m[2] ? Number(m[2]) : 0
  const c = Number(m[3])
  if (!Number.isFinite(a) || a === 0 || !Number.isFinite(b) || !Number.isFinite(c)) {
    return { ok: false, error: 'Coefficient of x must be non-zero and finite.' }
  }
  return { ok: true, value: (c - b) / a }
}
