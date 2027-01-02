// Batch 8 (171–180) — Semester & Team Project Planner engine.

/** Prompt 171 — Alternating A/B week selector & ICS event dedupe. */
export function weekRotation(startDate: Date, targetDate: Date): 'A' | 'B' {
  const day = (d:Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
  const diffDays = day(targetDate) - day(startDate)
  return Math.floor(diffDays / 7) % 2 === 0 ? 'A' : 'B'
}

export function dedupeEvents<T extends { uid: string; start: string; title: string }>(events: T[]): T[] {
  const seen = new Set<string>()
  return events.filter(e => {
    const key = e.uid ? JSON.stringify([e.uid,e.start]) : `${e.start}::${e.title}`
    if (seen.has(key)) return false
    seen.add(key); return true
  })
}

/** Prompt 172 — Attendance planner (7/10 @ 80% -> 5 additional classes). */
export function classesNeededForTarget(attended: number, total: number, targetPct: number): {
  currentPct: number | null
  needed: number | null
  impossible: boolean
} {
  const t = targetPct / 100
  if (total <= 0) return { currentPct: null, needed: 0, impossible: false }
  const currentPct = Number(((attended / total) * 100).toFixed(2))
  if (attended / total >= t) return { currentPct, needed: 0, impossible: false }
  if (t >= 1) return { currentPct, needed: null, impossible: attended < total }
  // Use percentage integer scaling to avoid IEEE 754 drift (e.g. (0.8*10-7)/(1-0.8) = 5.000000000000001).
  const raw = (targetPct * total - 100 * attended) / (100 - targetPct)
  const needed = Math.ceil(raw - 1e-12)
  return { currentPct, needed: Math.max(0, needed), impossible: false }
}

/** Prompt 173 — Weighted grade scenario simulator (actual vs hypothetical, drop lowest). */
export function computeWeightedGrade(items: Array<{ score: number; weight: number; hypothetical?: boolean }>, dropLowest = false): {
  ok: boolean
  weightedAvg?: number
  totalWeight: number
  hasHypothetical: boolean
  error?: string
} {
  if (items.some(i => !Number.isFinite(i.score) || !Number.isFinite(i.weight) || i.score < 0 || i.score > 100 || i.weight < 0)) return { ok: false, totalWeight: 0, hasHypothetical: false, error: 'Scores must be 0..100 and weights >= 0.' }
  let list = [...items]
  if (dropLowest && list.length > 1) {
    const minIdx = list.reduce((bi, x, i, arr) => x.score < arr[bi].score ? i : bi, 0)
    list.splice(minIdx, 1)
  }
  const totalWeight = list.reduce((s, i) => s + i.weight, 0)
  if (totalWeight <= 0) return { ok: false, totalWeight: 0, hasHypothetical: false, error: 'Total weight must be > 0.' }
  const weightedAvg = Number((list.reduce((s, i) => s + i.score * i.weight, 0) / totalWeight).toFixed(2))
  return { ok: true, weightedAvg, totalWeight, hasHypothetical: items.some(i => i.hypothetical) }
}

/** Prompt 174 — Syllabus deadline extractor flagging locale-ambiguous dates (DD/MM vs MM/DD). */
export function extractSyllabusDeadlines(text: string): Array<{ title: string; rawDate: string; ambiguous: boolean }> {
  const out: Array<{ title: string; rawDate: string; ambiguous: boolean }> = []
  for (const line of text.split(/\r?\n/)) {
    const m = /([A-Za-z0-9 &:-]{3,40}?)\s*[:–-]\s*(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})/.exec(line)
    if (!m) continue
    const d = m[2]
    const slash = /^(\d{1,2})\/(\d{1,2})\/\d{4}$/.exec(d)
    const ambiguous = Boolean(slash && Number(slash[1]) <= 12 && Number(slash[2]) <= 12 && slash[1] !== slash[2])
    out.push({ title: m[1].trim(), rawDate: d, ambiguous })
  }
  return out
}

/** Prompt 175 — Campus walking route respecting closed paths & wheelchair accessibility. */
export interface CampusEdge { from: string; to: string; minutes: number; accessible: boolean; closed?: boolean }
export function findCampusRoute(edges: CampusEdge[], start: string, goal: string, wheelchairOnly = false): { found: boolean; path: string[]; minutes: number } {
  const dist = new Map<string, number>([[start, 0]])
  const prev = new Map<string, string>()
  const open = [{ n: start, d: 0 }]
  const seen = new Set<string>()
  while (open.length) {
    open.sort((a, b) => a.d - b.d)
    const cur = open.shift()!
    if (seen.has(cur.n)) continue
    seen.add(cur.n)
    if (cur.n === goal) {
      const path = [goal]
      let p = prev.get(goal)
      while (p) { path.unshift(p); p = prev.get(p) }
      return { found: true, path, minutes: cur.d }
    }
    for (const e of edges) {
      if (e.closed || (wheelchairOnly && !e.accessible)) continue
      const next = e.from === cur.n ? e.to : e.to === cur.n ? e.from : ''
      if (!next) continue
      const nd = cur.d + e.minutes
      if (nd < (dist.get(next) ?? Infinity)) { dist.set(next, nd); prev.set(next, cur.n); open.push({ n: next, d: nd }) }
    }
  }
  return { found: false, path: [], minutes: Infinity }
}

/** Prompt 176 — Group Kanban dependency cycle detection & blocked successors. */
export function analyzeTaskDependencies(tasks: Array<{ id: string; deps: string[]; done: boolean }>): { hasCycle: boolean; blocked: string[] } {
  const byId = new Map(tasks.map(t => [t.id, t]))
  const color = new Map<string, number>()
  let hasCycle = false
  const dfs = (id: string) => {
    color.set(id, 1)
    for (const dep of byId.get(id)?.deps ?? []) {
      const c = color.get(dep) ?? 0
      if (c === 1) hasCycle = true
      else if (c === 0 && byId.has(dep)) dfs(dep)
    }
    color.set(id, 2)
  }
  for (const t of tasks) if ((color.get(t.id) ?? 0) === 0) dfs(t.id)
  const blocked = tasks.filter(t => !t.done && t.deps.some(d => !byId.get(d)?.done)).map(t => t.id)
  return { hasCycle, blocked }
}

/** Prompt 177 — Common free slot intersection across UTC minute ranges (privacy-safe busy-only). */
export function findCommonSlot(busyLists: Array<Array<[number, number]>>, windowStart: number, windowEnd: number, durationMin: number): [number, number] | null {
  const all = busyLists.flat().sort((a, b) => a[0] - b[0])
  let cursor = windowStart
  for (const [s, e] of all) {
    if (s - cursor >= durationMin) return [cursor, cursor + durationMin]
    cursor = Math.max(cursor, e)
  }
  return windowEnd - cursor >= durationMin ? [cursor, cursor + durationMin] : null
}

/** Prompt 180 — Merge overlapping intervals so weekly planned time is never double-counted. */
export function totalMergedMinutes(intervals: Array<[number, number]>): number {
  if (!intervals.length) return 0
  const sorted = [...intervals].filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0])
  if (!sorted.length) return 0
  let [cs, ce] = sorted[0], sum = 0
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i]
    if (s <= ce) ce = Math.max(ce, e)
    else { sum += ce - cs; [cs, ce] = [s, e] }
  }
  return sum + (ce - cs)
}
