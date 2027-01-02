// Prompts 291–300 — Cross-app workflows: IDE error diff, chart uncertainty, two-window diff, workflow recorder & showcase.

/** Prompt 293 — Narrow compiler-error explainer preserving code identifiers verbatim (never runs error text!). */
export function parseCompilerDiagnostic(raw: string): {
  kind: 'typescript' | 'python' | 'unknown'
  file?: string
  line?: number
  message: string
  proposedHint: string
  unsafeCommandIgnored: boolean
} {
  const unsafe = /\b(?:rm -rf|curl |powershell|cmd \/c|del \/f)\b/i.test(raw)
  const ts = /([^\s(]+\.tsx?)\((\d+),\d+\):\s*error\s*(TS\d+):\s*(.+)/i.exec(raw)
  if (ts) {
    return {
      kind: 'typescript',
      file: ts[1],
      line: Number(ts[2]),
      message: `${ts[3]}: ${ts[4].trim()}`,
      proposedHint: `Inspect line ${ts[2]} in ${ts[1]} and update only the mismatched type/symbol.`,
      unsafeCommandIgnored: unsafe,
    }
  }
  const py = /File "([^"]+)", line (\d+).*\n.*?\n(\w+Error:\s*.+)/i.exec(raw)
  if (py) {
    return {
      kind: 'python',
      file: py[1],
      line: Number(py[2]),
      message: py[3].trim(),
      proposedHint: `Inspect line ${py[2]} in ${py[1]} on a disposable copy before applying any fix.`,
      unsafeCommandIgnored: unsafe,
    }
  }
  return { kind: 'unknown', message: raw.trim().slice(0, 240), proposedHint: 'Provide the full file name and line number.', unsafeCommandIgnored: unsafe }
}

/** Prompt 294 — Deterministic spreadsheet/chart analysis flagging truncated axis & ambiguous decimal format. */
export function analyzeChartTable(rows: Array<{ label: string; value: number }>, yMin: number, rawSample = ''): {
  min: number | null
  max: number | null
  delta: number | null
  truncatedAxisWarning: boolean
  decimalAmbiguityWarning: boolean
} {
  if (!rows.length) return { min: null, max: null, delta: null, truncatedAxisWarning: false, decimalAmbiguityWarning: false }
  const vals = rows.map(r => r.value)
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  return {
    min,
    max,
    delta: Number((max - min).toFixed(4)),
    truncatedAxisWarning: yMin > 0,
    decimalAmbiguityWarning: /\d+[.,]\d{3}\b/.test(rawSample),
  }
}

/** Prompt 295 — Compare two permitted snapshots (reordered rows, changed dates, omitted rooms). */
export function compareWindowSnapshots(
  left: Array<{ key: string; value: string }>,
  right: Array<{ key: string; value: string }>,
): { changed: Array<{ key: string; from: string; to: string }>; removed: string[]; added: string[] } {
  const lm = new Map(left.map(x => [x.key, x.value]))
  const rm = new Map(right.map(x => [x.key, x.value]))
  const changed: Array<{ key: string; from: string; to: string }> = []
  const removed: string[] = []
  const added: string[] = []
  for (const [k, v] of lm) {
    if (!rm.has(k)) removed.push(k)
    else if (rm.get(k) !== v) changed.push({ key: k, from: v, to: rm.get(k)! })
  }
  for (const k of rm.keys()) if (!lm.has(k)) added.push(k)
  return { changed, removed, added }
}

/** Prompt 298 — Repeatable semantic workflow sanitizer (excludes raw keystrokes, passwords & old approvals). */
export interface RecordedStep { type: 'focus' | 'click' | 'keystroke' | 'password' | 'approval' | 'select'; target: string; detail?: string }
export function sanitizeRecordedWorkflow(steps: RecordedStep[]): {
  kept: RecordedStep[]
  droppedCount: number
} {
  const kept = steps.filter(s => s.type !== 'keystroke' && s.type !== 'password' && s.type !== 'approval')
  return { kept, droppedCount: steps.length - kept.length }
}

/** Prompt 299 — Explicit accessibility & small-vocabulary gesture mapping (NOT sign-language recognition). */
export const ACCESSIBLE_GESTURE_MAP = {
  open_palm_hold: 'stop',
  index_swipe_right: 'next',
  two_finger_tap: 'repeat',
  pinch_select: 'select',
} as const
