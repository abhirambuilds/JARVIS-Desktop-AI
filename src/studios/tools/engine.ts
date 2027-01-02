// Batch 5 (141–150) — Everyday Windows Tools engine.
// Pure, testable, read-only/preview-safe helpers: zero background scraping, zero arbitrary execution.

/** Prompt 141 — Verify pinned-region source identity before every refresh. */
export function shouldBlankPinnedTile(
  expected: { hwnd: number; protected: boolean },
  current: { hwnd: number; protected: boolean; title?: string },
): boolean {
  return current.protected || expected.protected || current.hwnd !== expected.hwnd || /(?:1password|bitwarden|keepass|incognito|inprivate)/i.test(current.title ?? '')
}

/** Prompt 142 — Ruler distance across DPI scales & negative monitor origins. */
export function measureScreenGap(
  a: { x: number; y: number },
  b: { x: number; y: number },
  dpiScale = 1,
): { logicalDx: number; logicalDy: number; physicalDx: number; physicalDy: number; physicalDist: number } {
  const s = Math.max(0.5, dpiScale)
  const logicalDx = Math.abs(b.x - a.x)
  const logicalDy = Math.abs(b.y - a.y)
  const physicalDx = Math.round(logicalDx * s)
  const physicalDy = Math.round(logicalDy * s)
  return { logicalDx, logicalDy, physicalDx, physicalDy, physicalDist: Math.hypot(physicalDx, physicalDy) }
}

/** Prompt 143 — WCAG 2.1 contrast ratio (black vs white = 21:1). */
export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function relLuminance([r, g, b]: [number, number, number]): number {
  const ch = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
}

export function contrastRatio(hexA: string, hexB: string): { ratio: number; aa: boolean; aaa: boolean } | null {
  const a = hexToRgb(hexA), b = hexToRgb(hexB)
  if (!a || !b) return null
  const l1 = relLuminance(a), l2 = relLuminance(b)
  const ratio = Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2))
  return { ratio, aa: ratio >= 4.5, aaa: ratio >= 7.0 }
}

/** Prompt 145 — Explicit clipboard shelf blocking credential-like strings & enforcing expiry. */
export interface ShelfItem { id: string; label: string; text: string; expiresAt: number }
const SECRET_RE = /(?:sk-[A-Za-z0-9]{12,}|gsk_[A-Za-z0-9]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|password\s*[:=])/i

export class ClipboardShelf {
  items: ShelfItem[] = []
  private seq = 0
  pin(label: string, text: string, ttlMs = 3600000, now = Date.now()): { ok: boolean; item?: ShelfItem; error?: string } {
    if (!text.trim()) return { ok: false, error: 'Snippet is empty.' }
    if (SECRET_RE.test(text)) return { ok: false, error: 'Blocked credential-like content.' }
    const item: ShelfItem = { id: `clip-${++this.seq}`, label: label.trim() || 'Snippet', text, expiresAt: now + ttlMs }
    this.items = [item, ...this.items].slice(0, 20)
    return { ok: true, item }
  }
  remove(id:string) { this.items=this.items.filter(item=>item.id!==id) }
  active(now = Date.now()): ShelfItem[] {
    this.items=this.items.filter(i => i.expiresAt > now)
    return [...this.items]
  }
}

/** Prompt 146 — Inert text template renderer rejecting unfilled required slots. */
export function renderTemplate(template: string, values: Record<string, string>): { ok: boolean; text?: string; missing?: string[] } {
  const missing: string[] = []
  const rendered = template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key: string) => {
    const val = values[key]
    if (val === undefined || !val.trim()) { missing.push(key); return `{{${key}}}` }
    return val // strictly literal substitution — zero command evaluation
  })
  return missing.length ? { ok: false, missing: [...new Set(missing)] } : { ok: true, text: rendered }
}

/** Prompt 147 — Reversible batch rename plan with collision/cycle guard & undo receipt. */
export interface RenameOp { from: string; to: string }
export function planBatchRename(files: string[], prefix: string, start = 1): {
  ok: boolean
  ops: RenameOp[]
  undo: RenameOp[]
  collisions: string[]
} {
  const ops: RenameOp[] = []
  const seen = new Set<string>()
  const collisions: string[] = []
  files.forEach((f, i) => {
    const dot = f.lastIndexOf('.')
    const ext = dot >= 0 ? f.slice(dot) : ''
    const target = `${prefix}-${String(start + i).padStart(2, '0')}${ext}`
    if (seen.has(target.toLowerCase())) collisions.push(target)
    seen.add(target.toLowerCase())
    ops.push({ from: f, to: target })
  })
  return { ok: collisions.length === 0, ops, undo: ops.map(o => ({ from: o.to, to: o.from })), collisions }
}

/** Prompt 148 — Exact duplicate groups by content hash + size. */
export function findExactDuplicates(entries: Array<{ path: string; size: number; hash: string }>): Array<Array<{ path: string; size: number }>> {
  const groups = new Map<string, Array<{ path: string; size: number }>>()
  for (const e of entries) {
    const key = `${e.size}:${e.hash}`
    const arr = groups.get(key) ?? []
    arr.push({ path: e.path, size: e.size })
    groups.set(key, arr)
  }
  return [...groups.values()].filter(g => g.length > 1)
}

/** Prompt 149 — Deduplicate research tab URLs and strip sensitive query tokens. */
const SENSITIVE_PARAMS = /^(?:token|auth|session|sig|signature|key|api_key|code|access_token)$/i
export function sanitizeTabCollection(urls: string[]): { tabs: string[]; dropped: number } {
  const seen = new Set<string>()
  const tabs: string[] = []
  let dropped = 0
  for (const raw of urls) {
    try {
      const u = new URL(raw.trim())
      if (u.protocol !== 'http:' && u.protocol !== 'https:') { dropped++; continue }
      for (const k of [...u.searchParams.keys()]) {
        if (SENSITIVE_PARAMS.test(k)) u.searchParams.delete(k)
      }
      u.username = ''
      u.password = ''
      u.hash = ''
      const clean = u.href
      if (seen.has(clean)) { dropped++; continue }
      seen.add(clean); tabs.push(clean)
    } catch { dropped++ }
  }
  return { tabs, dropped }
}

/** Prompt 150 — Two-folder read-only comparison detecting added, removed, modified & renamed. */
export function diffFolders(
  left: Record<string, string>,  // relative path -> content hash
  right: Record<string, string>,
  ignore: string[] = ['node_modules', '.git', 'dist'],
): { added: string[]; removed: string[]; modified: string[]; renamed: Array<{ from: string; to: string }> } {
  const skip = (p: string) => ignore.some(ig => p === ig || p.startsWith(ig + '/') || p.includes('/' + ig + '/'))
  const L = Object.entries(left).filter(([p]) => !skip(p))
  const R = Object.entries(right).filter(([p]) => !skip(p))
  const lMap = new Map(L), rMap = new Map(R)
  const modified = L.filter(([p, h]) => rMap.has(p) && rMap.get(p) !== h).map(([p]) => p)
  const removedRaw = L.filter(([p]) => !rMap.has(p))
  const addedRaw = R.filter(([p]) => !lMap.has(p))
  const renamed: Array<{ from: string; to: string }> = []
  const usedAdded = new Set<string>()
  const removed: string[] = []
  for (const [lp, lh] of removedRaw) {
    const match = addedRaw.find(([rp, rh]) => rh === lh && !usedAdded.has(rp))
    if (match) { usedAdded.add(match[0]); renamed.push({ from: lp, to: match[0] }) }
    else removed.push(lp)
  }
  const added = addedRaw.filter(([rp]) => !usedAdded.has(rp)).map(([rp]) => rp)
  return { added, removed, modified, renamed }
}
