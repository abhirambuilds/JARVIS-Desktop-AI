// Batch 9 (181–190) — Interview & Engineering Portfolio Studio engine.
// Read-only static analysis, evidence-backed bullets, speaking coach metrics,
// teleprompter sync, timed pitch rehearsal, virtual Git 3-way merge (never touches real repo!).

/** Prompt 183 — Evidence-backed résumé bullet check (rejects unbacked numeric claims). */
export function validateResumeBullet(bullet: string, evidenceIds: string[], validEvidence: Set<string>): { ok: boolean; stale: boolean; reason?: string } {
  const hasNumber = /\d+%|\d+x|\d+\s*ms|\d+\s*s\b/i.test(bullet)
  if (hasNumber && !evidenceIds.length) return { ok: false, stale: false, reason: 'Numeric claim requires at least one evidence ID.' }
  const stale = evidenceIds.some(id => !validEvidence.has(id))
  if (stale) return { ok: false, stale: true, reason: 'Referenced evidence is missing or modified.' }
  return { ok: true, stale: false }
}

/** Prompt 184 — Map job-description required skills strictly to proven evidence. */
export function mapSkillsToEvidence(required: string[], evidenceText: string): { matched: string[]; gaps: string[] } {
  const low = evidenceText.toLowerCase()
  const matched: string[] = [], gaps: string[] = []
  for (const s of required) {
    if (low.includes(s.toLowerCase())) matched.push(s)
    else gaps.push(s)
  }
  return { matched, gaps }
}

/** Prompt 186 — Speaking coach metrics (WPM, pauses, fillers — zero accent/emotion judgment). */
export function analyzeRehearsalSpeech(transcript: string, totalSec: number, silenceSec = 0): {
  words: number
  speakingSec: number
  wpm: number
  fillerCount: number
} {
  const tokens = transcript.toLowerCase().match(/[a-z']+/g) ?? []
  const speakingSec = Math.max(0.5, totalSec - silenceSec)
  const fillerCount = tokens.filter(t => t === 'um' || t === 'uh' || t === 'like' || t === 'basically').length
  return { words: tokens.length, speakingSec, wpm: Math.round((tokens.length / speakingSec) * 60), fillerCount }
}

/** Prompt 187 — Teleprompter line alignment surviving skips & repeats. */
export function alignTeleprompter(scriptLines: string[], recentWords: string, currentIdx = 0): number {
  const needle = new Set(recentWords.toLowerCase().match(/[a-z0-9]+/g) ?? [])
  if (!needle.size) return currentIdx
  let bestIdx = currentIdx, bestScore = 0
  for (let i = 0; i < scriptLines.length; i++) {
    const words = scriptLines[i].toLowerCase().match(/[a-z0-9]+/g) ?? []
    const hits = words.filter(w => needle.has(w)).length
    const score = hits / Math.max(1, words.length)
    if (score > bestScore && score >= 0.4) { bestScore = score; bestIdx = i }
  }
  return bestIdx
}

/** Prompt 188 — Timed pitch rehearsal segment budget tracker. */
export function checkPitchBudget(segments: Array<{ name: string; budgetSec: number; actualSec: number }>): { totalSec: number; overrunSegments: string[] } {
  return {
    totalSec: segments.reduce((s, x) => s + x.actualSec, 0),
    overrunSegments: segments.filter(x => x.actualSec > x.budgetSec).map(x => x.name),
  }
}

/** Prompt 189 — Virtual 3-way line merge simulator (never touches real Git repo). */
export function threeWayMerge(base: string, ours: string, theirs: string): { conflict: boolean; merged: string } {
  const b = base.split('\n'), o = ours.split('\n'), t = theirs.split('\n')
  const len = Math.max(b.length, o.length, t.length)
  const out: string[] = []
  let conflict = false
  for (let i = 0; i < len; i++) {
    const bl = b[i] ?? '', ol = o[i] ?? '', tl = t[i] ?? ''
    if (ol === tl || tl === bl) out.push(ol)
    else if (ol === bl) out.push(tl)
    else { conflict = true; out.push(`<<<<<<< ours\n${ol}\n=======\n${tl}\n>>>>>>> theirs`) }
  }
  return { conflict, merged: out.join('\n') }
}

/** Prompt 190 — Safe offline portfolio shot list (no OBS/streaming required). */
export function buildDemoShotList(scenes: Array<{ name: string; durationSec: number; usesPrivateData?: boolean }>): { safeScenes: typeof scenes; excluded: string[] } {
  return {
    safeScenes: scenes.filter(s => !s.usesPrivateData),
    excluded: scenes.filter(s => s.usesPrivateData).map(s => s.name),
  }
}
