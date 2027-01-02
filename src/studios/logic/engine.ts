// Batch 4 (131–140) — Digital Logic, Processors & Algorithms engine.
// Pure educational models, strict recursive-descent parsing, zero eval/shell/OS changes.

/** Prompt 131 — Safe Boolean expression parser & full truth table generator (max 4 vars). */
export function evaluateBoolean(expr: string, env: Record<string, boolean>): boolean {
  const tokens = expr.toUpperCase().replace(/\(/g, ' ( ').replace(/\)/g, ' ) ').trim().split(/\s+/).filter(Boolean)
  if (!tokens.length || tokens.length > 64) throw new Error('Invalid expression length.')
  let pos = 0
  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]
  const parseOr = (): boolean => {
    let v = parseXor()
    while (peek() === 'OR' || peek() === '|') { consume(); v = parseXor() || v }
    return v
  }
  const parseXor = (): boolean => {
    let v = parseAnd()
    while (peek() === 'XOR' || peek() === '^') { consume(); v = v !== parseAnd() }
    return v
  }
  const parseAnd = (): boolean => {
    let v = parseNot()
    while (peek() === 'AND' || peek() === '&') { consume(); v = parseNot() && v }
    return v
  }
  const parseNot = (): boolean => {
    if (peek() === 'NOT' || peek() === '!') { consume(); return !parseNot() }
    return parseAtom()
  }
  const parseAtom = (): boolean => {
    const t = consume()
    if (!t) throw new Error('Unexpected end of expression.')
    if (t === '(') {
      const inner = parseOr()
      if (consume() !== ')') throw new Error('Missing closing parenthesis.')
      return inner
    }
    if (t === '1' || t === 'TRUE') return true
    if (t === '0' || t === 'FALSE') return false
    if (!/^[A-Z]$/.test(t) || !(t in env)) throw new Error(`Unknown token: ${t}`)
    return env[t]
  }
  const res = parseOr()
  if (pos !== tokens.length) throw new Error(`Unexpected token: ${tokens[pos]}`)
  return res
}

export function buildTruthTable(expr: string, vars: string[]): Array<{ inputs: Record<string, boolean>; out: boolean }> {
  if (vars.length < 1 || vars.length > 4) throw new Error('Support 1 to 4 Boolean variables.')
  const rows: Array<{ inputs: Record<string, boolean>; out: boolean }> = []
  const total = 1 << vars.length
  for (let i = 0; i < total; i++) {
    const inputs: Record<string, boolean> = {}
    vars.forEach((v, idx) => { inputs[v.toUpperCase()] = Boolean((i >> (vars.length - 1 - idx)) & 1) })
    rows.push({ inputs, out: evaluateBoolean(expr, inputs) })
  }
  return rows
}

/** Prompt 132 — Gray-code 2..4 variable K-map layout & truth-table equivalence check. */
export const GRAY_2 = ['00', '01', '11', '10']
export function kmapOrder(vars: number): { rows: string[]; cols: string[] } {
  if (vars === 2) return { rows: ['0', '1'], cols: ['0', '1'] }
  if (vars === 3) return { rows: ['0', '1'], cols: GRAY_2 }
  return { rows: GRAY_2, cols: GRAY_2 }
}

export function verifySimplification(original: string, simplified: string, vars: string[], dontCares: number[] = []): boolean {
  const dc = new Set(dontCares)
  const total = 1 << vars.length
  for (let i = 0; i < total; i++) {
    if (dc.has(i)) continue
    const env: Record<string, boolean> = {}
    vars.forEach((v, idx) => { env[v.toUpperCase()] = Boolean((i >> (vars.length - 1 - idx)) & 1) })
    if (evaluateBoolean(original, env) !== evaluateBoolean(simplified, env)) return false
  }
  return true
}

/** Prompt 133 — Digital timing analyzer (D flip-flop with unknown initial state & sync reset). */
export function simulateDff(dSeq: number[], resetSeq: number[]): Array<{ cycle: number; d: number; rst: number; q: string }> {
  let q: string = 'X'
  return dSeq.map((d, cycle) => {
    const rst = resetSeq[cycle] ?? 0
    if (rst) q = '0'
    else q = d ? '1' : '0'
    return { cycle, d, rst, q }
  })
}

/** Prompt 134 — Two's complement binary arithmetic microscope (carry vs signed overflow). */
export function twosComplement(value: number, bits = 8): string {
  const mask = (1 << bits) - 1
  return ((value & mask) >>> 0).toString(2).padStart(bits, '0')
}

export function addBinarySigned(a: number, b: number, bits = 8): {
  sumSigned: number
  sumBits: string
  carryOut: boolean
  overflow: boolean
} {
  const mask = (1 << bits) - 1
  const ua = a & mask
  const ub = b & mask
  const raw = ua + ub
  const carryOut = raw > mask
  const resU = raw & mask
  const signBit = 1 << (bits - 1)
  const sumSigned = resU >= signBit ? resU - (1 << bits) : resU
  const overflow = ((ua & signBit) === (ub & signBit)) && ((resU & signBit) !== (ua & signBit))
  return { sumSigned, sumBits: resU.toString(2).padStart(bits, '0'), carryOut, overflow }
}

/** Prompt 135 — 5-stage educational pipeline stall calculator (load-use hazard). */
export function simulatePipeline(instructions: Array<{ op: 'LW' | 'ADD' | 'SUB'; rd: string; rs1?: string; rs2?: string }>, forwarding = true): {
  cycles: number
  stalls: number
} {
  let stalls = 0
  for (let i = 1; i < instructions.length; i++) {
    const prev = instructions[i - 1]
    const cur = instructions[i]
    const usesPrev = cur.rs1 === prev.rd || cur.rs2 === prev.rd
    if (!usesPrev) continue
    if (forwarding) {
      if (prev.op === 'LW') stalls += 1 // load-use still stalls 1 cycle with forwarding
    } else {
      stalls += 2
    }
  }
  return { cycles: instructions.length + 4 + stalls, stalls }
}

/** Prompt 136 — Bounded cache locality simulator (direct-mapped / set-associative, LRU). */
export function simulateCache(addresses: number[], capacityBytes: number, blockBytes: number, ways = 1): {
  hits: number
  misses: number
  evictions: number
  hitRate: number
} {
  const sets = Math.max(1, Math.floor(capacityBytes / (blockBytes * ways)))
  const table: number[][] = Array.from({ length: sets }, () => [])
  let hits = 0, misses = 0, evictions = 0
  for (const addr of addresses) {
    const block = Math.floor(addr / blockBytes)
    const setIdx = ((block % sets) + sets) % sets
    const tag = Math.floor(block / sets)
    const bucket = table[setIdx]
    const pos = bucket.indexOf(tag)
    if (pos >= 0) {
      hits++
      bucket.splice(pos, 1)
      bucket.push(tag) // LRU refresh
    } else {
      misses++
      if (bucket.length >= ways) { bucket.shift(); evictions++ }
      bucket.push(tag)
    }
  }
  return { hits, misses, evictions, hitRate: addresses.length ? hits / addresses.length : 0 }
}

/** Prompt 137 — OS CPU scheduling lab (FCFS, SJF non-preemptive, Round Robin). */
export interface Job { id: string; arrival: number; burst: number }
export function scheduleJobs(jobs: Job[], policy: 'fcfs' | 'sjf' | 'rr', quantum = 2): {
  ok: boolean
  avgWait?: number
  avgTurnaround?: number
  order: Array<{ id: string; start: number; end: number }>
  error?: string
} {
  if (jobs.length > 2000 || jobs.some(j => !j.id.trim() || !Number.isFinite(j.arrival) || j.arrival < 0 ||
      !Number.isFinite(j.burst) || j.burst <= 0) || new Set(jobs.map(j => j.id)).size !== jobs.length)
    return { ok:false, order:[], error:'Use up to 2000 unique job IDs, nonnegative arrivals and positive bursts.' }
  if (policy === 'rr' && (!Number.isFinite(quantum) || quantum <= 0)) return { ok: false, order: [], error: 'Quantum must be > 0.' }
  if (policy === 'rr' && jobs.reduce((sum,j)=>sum+Math.ceil(j.burst / quantum),0)>50000)
    return { ok:false, order:[], error:'Increase the quantum to stay within 50000 slices.' }
  const rem = jobs.map(j => ({ ...j, left: j.burst, done: 0 })).sort((a,b)=>a.arrival-b.arrival)
  const order: Array<{ id: string; start: number; end: number }> = []
  let t = 0
  if (policy === 'rr') {
    const q: typeof rem = []
    let index = 0
    const enqueue = () => {
      while(index < rem.length && rem[index].arrival <= t) q.push(rem[index++])
    }
    while (index < rem.length || q.length) {
      if (!q.length) t = Math.max(t,rem[index].arrival)
      enqueue()
      const cur = q.shift()!
      const step = Math.min(quantum, cur.left)
      order.push({ id: cur.id, start: t, end: t + step })
      t += step
      cur.left = cur.left <= step * (1 + 1e-12) ? 0 : cur.left - step
      enqueue()
      if (cur.left > 0) q.push(cur)
      else cur.done = t
    }
  } else {
    while (rem.some(j => j.left > 0)) {
      const ready = rem.filter(j => j.left > 0 && j.arrival <= t)
      if (!ready.length) { t = rem.find(j=>j.left>0)!.arrival; continue }
      ready.sort((a, b) => policy === 'sjf' ? (a.burst - b.burst || a.arrival - b.arrival) : a.arrival - b.arrival)
      const cur = ready[0]
      order.push({ id: cur.id, start: t, end: t + cur.left })
      t += cur.left
      cur.left = 0
      cur.done = t
    }
  }
  const avgTurnaround = rem.reduce((s, j) => s + (j.done - j.arrival), 0) / Math.max(1, rem.length)
  const avgWait = rem.reduce((s, j) => s + (j.done - j.arrival - j.burst), 0) / Math.max(1, rem.length)
  return { ok: true, avgWait, avgTurnaround, order }
}

/** Prompt 138 — Sorting race with deterministic operation counts & stability. */
export function sortRace(input: number[]): {
  insertion: { sorted: number[]; comparisons: number; writes: number }
  merge: { sorted: number[]; comparisons: number; writes: number }
} {
  const a = [...input]
  let ic = 0, iw = 0
  for (let i = 1; i < a.length; i++) {
    const key = a[i]; let j = i - 1
    while (j >= 0 && (++ic, a[j] > key)) { a[j + 1] = a[j]; iw++; j-- }
    a[j + 1] = key; iw++
  }
  let mc = 0, mw = 0
  const msort = (arr: number[]): number[] => {
    if (arr.length <= 1) return arr
    const mid = arr.length >> 1
    const L = msort(arr.slice(0, mid))
    const R = msort(arr.slice(mid))
    const out: number[] = []
    let i = 0, j = 0
    while (i < L.length && j < R.length) {
      mc++
      if (L[i] <= R[j]) out.push(L[i++])
      else out.push(R[j++])
      mw++
    }
    while (i < L.length) { out.push(L[i++]); mw++ }
    while (j < R.length) { out.push(R[j++]); mw++ }
    return out
  }
  return {
    insertion: { sorted: a, comparisons: ic, writes: iw },
    merge: { sorted: msort([...input]), comparisons: mc, writes: mw },
  }
}

/** Prompt 139 — Weighted grid pathfinding (BFS, Dijkstra, A* with admissible Manhattan). */
export function findGridPath(
  weights: number[][],
  start: [number, number],
  goal: [number, number],
  algo: 'bfs' | 'dijkstra' | 'astar',
): { found: boolean; path: Array<[number, number]>; cost: number; expanded: number } {
  const H = weights.length, W = weights[0]?.length ?? 0
  const key = (r: number, c: number) => `${r},${c}`
  const dist = new Map<string, number>([[key(start[0], start[1]), 0]])
  const prev = new Map<string, [number, number]>()
  const open: Array<{ r: number; c: number; g: number; f: number }> = [{ r: start[0], c: start[1], g: 0, f: 0 }]
  const seen = new Set<string>()
  let expanded = 0
  while (open.length) {
    open.sort((a, b) => a.f - b.f)
    const cur = open.shift()!
    const ck = key(cur.r, cur.c)
    if (seen.has(ck)) continue
    seen.add(ck); expanded++
    if (cur.r === goal[0] && cur.c === goal[1]) {
      const path: Array<[number, number]> = [[cur.r, cur.c]]
      let p = prev.get(ck)
      while (p) { path.unshift(p); p = prev.get(key(p[0], p[1])) }
      return { found: true, path, cost: cur.g, expanded }
    }
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = cur.r + dr, nc = cur.c + dc
      if (nr < 0 || nc < 0 || nr >= H || nc >= W || weights[nr][nc] <= 0) continue
      const step = algo === 'bfs' ? 1 : weights[nr][nc]
      const ng = cur.g + step
      const nk = key(nr, nc)
      if (ng < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, ng); prev.set(nk, [cur.r, cur.c])
        const h = algo === 'astar' ? Math.abs(nr - goal[0]) + Math.abs(nc - goal[1]) : 0
        open.push({ r: nr, c: nc, g: ng, f: ng + h })
      }
    }
  }
  return { found: false, path: [], cost: Infinity, expanded }
}

/** Prompt 140 — Reversible Binary Search Tree sandbox (handles two-child root deletion). */
export interface BstNode { v: number; l: BstNode | null; r: BstNode | null }
export function bstInsert(root: BstNode | null, v: number): BstNode {
  if (!root) return { v, l: null, r: null }
  if (v < root.v) return { ...root, l: bstInsert(root.l, v) }
  if (v > root.v) return { ...root, r: bstInsert(root.r, v) }
  return root
}
export function bstDelete(root: BstNode | null, v: number): BstNode | null {
  if (!root) return null
  if (v < root.v) return { ...root, l: bstDelete(root.l, v) }
  if (v > root.v) return { ...root, r: bstDelete(root.r, v) }
  if (!root.l) return root.r
  if (!root.r) return root.l
  let minNode = root.r
  while (minNode.l) minNode = minNode.l
  return { v: minNode.v, l: root.l, r: bstDelete(root.r, minNode.v) }
}
export function bstInorder(root: BstNode | null): number[] {
  return root ? [...bstInorder(root.l), root.v, ...bstInorder(root.r)] : []
}
