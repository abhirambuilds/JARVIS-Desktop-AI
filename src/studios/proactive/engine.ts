// Batch 10 (191–200) — Proactive Automation, Dictionary, Feeds, Monitors & Spoken Dashboard engine.

/** Prompt 191 — Scoped pronunciation/spelling dictionary (dictation-only, never grants approvals). */
export function applyDictionary(text: string, entries: Array<{ spoken: string; written: string }>): string {
  let out = text
  for (const e of entries) {
    if (!e.spoken.trim()) continue
    out = out.replace(new RegExp(`\\b${e.spoken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), () => e.written)
  }
  return out
}

/** Prompt 192 — Safe RSS/Atom parser stripping markup & rejecting untrusted HTML. */
export function parseFeedItems(xml: string): { items: Array<{ title: string; link: string }>; invalid: boolean } {
  if (!/<(?:rss|feed)\b/i.test(xml)) return { items: [], invalid: true }
  const items: Array<{ title: string; link: string }> = []
  const seen = new Set<string>()
  for (const m of xml.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi)) {
    const body = m[1]
    const titleRaw = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1] ?? ''
    const title = titleRaw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').trim()
    const link = /<link[^>]*href="([^"]+)"/i.exec(body)?.[1] ?? /<link[^>]*>([\s\S]*?)<\/link>/i.exec(body)?.[1]?.trim() ?? ''
    if (!title || seen.has(title.toLowerCase())) continue
    if (link && !/^https?:\/\//i.test(link)) continue
    seen.add(title.toLowerCase())
    items.push({ title, link })
  }
  return { items, invalid: false }
}

/** Prompt 193 — Campus notice meaningful region diff (keep timetable changes, ignore view counts). */
export function detectNoticeChange(prevRegion: string, nextRegion: string): boolean {
  const norm = (s: string) => s.replace(/\b\d+\s+views?\b/gi, '').replace(/\s+/g, ' ').trim().toLowerCase()
  return norm(prevRegion) !== norm(nextRegion)
}

/** Prompt 194 — Download completion detector (ignores temp extensions, never executes). */
export function isDownloadComplete(filename: string, sizeHistory: number[]): boolean {
  if (/\.(?:part|crdownload|tmp|partial)$/i.test(filename)) return false
  if (sizeHistory.length < 2 || sizeHistory.at(-1)! <= 0) return false
  return sizeHistory.at(-1) === sizeHistory.at(-2)
}

/** Prompt 195 — Build/experiment monitor (100% progress alone != success without exit 0). */
export function classifyBuildStatus(exitCode: number | null, progressPct: number, stalled: boolean): 'success' | 'failed' | 'running' | 'stalled' | 'unknown' {
  if (exitCode === 0) return 'success'
  if (exitCode !== null && exitCode !== 0) return 'failed'
  if (stalled) return 'stalled'
  if (progressPct >= 100 && exitCode === null) return 'unknown'
  return 'running'
}

/** Prompt 196 — Visual rule engine with cycle guard, budget & local-notice-only actions. */
export interface RuleNode { id: string; trigger: string; condition: string; action: 'inbox-notice'; enabled: boolean }
export function evaluateRules(rules: RuleNode[], event: { trigger: string; context: string; budget: number }): Array<{ ruleId: string; decision: string }> {
  const decisions: Array<{ ruleId: string; decision: string }> = []
  let used = 0
  for (const r of rules) {
    if (!r.enabled) continue
    if (r.trigger !== event.trigger) continue
    if (used >= event.budget) { decisions.push({ ruleId: r.id, decision: 'budget-exceeded' }); continue }
    if (!event.context.toLowerCase().includes(r.condition.toLowerCase())) continue
    used++
    decisions.push({ ruleId: r.id, decision: 'queued-inbox-notice' })
  }
  return decisions
}

/** Prompt 197 — Quiet-window notification inbox preserving urgent approval alerts. */
export class NotificationInbox {
  held: Array<{ id: string; topic: string; text: string; urgent: boolean }> = []
  immediate: Array<{ id: string; topic: string; text: string }> = []
  private seq = 0
  push(topic: string, text: string, quietWindow: boolean, urgent = false): 'immediate' | 'held' {
    const id = `n-${++this.seq}`
    if (urgent || !quietWindow) { this.immediate.push({ id, topic, text }); return 'immediate' }
    this.held.push({ id, topic, text, urgent }); return 'held'
  }
  flush(): typeof this.held {
    const out = [...this.held]; this.held = []; return out
  }
}

/** Prompt 198 — Sanitized working-context manifest stripping tokens/secrets. */
export function sanitizeContextManifest(raw: { name: string; refs: Record<string, string> }): { name: string; refs: Record<string, string> } {
  const refs: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw.refs)) {
    if (/token|secret|password|approval|key/i.test(k)) continue
    refs[k] = v
  }
  return { name: raw.name.slice(0, 64), refs }
}

/** Prompt 200 — Spoken custom dashboard builder & untrusted layout sanitizer (zero JS eval). */
export const ALLOWED_WIDGETS = ['next-lab', 'current-build', 'exam-countdown', 'circuit-plot', 'attendance', 'inbox'] as const
export type WidgetId = typeof ALLOWED_WIDGETS[number]

export function parseDashboardRequest(text: string): WidgetId[] {
  const low = text.toLowerCase()
  const chosen: WidgetId[] = []
  if (/next lab|timetable|class/.test(low)) chosen.push('next-lab')
  if (/\b(?:current build|build status|build log|builds?|experiment)\b/.test(low.replace(/^build (?:me |my |a |the )*/, ""))) chosen.push('current-build')
  if (/exam|countdown|deadline/.test(low)) chosen.push('exam-countdown')
  if (/\b(?:circuit|rc|plot)\b/.test(low)) chosen.push('circuit-plot')
  if (/attendance/.test(low)) chosen.push('attendance')
  if (/inbox|notice|alert/.test(low)) chosen.push('inbox')
  return chosen
}

export function sanitizeDashboardLayout(raw: unknown): WidgetId[] {
  if (!Array.isArray(raw)) return []
  const allowed = new Set<string>(ALLOWED_WIDGETS)
  return [...new Set(raw.filter((x): x is WidgetId => typeof x === 'string' && allowed.has(x)))]
}

export function swapDashboardWidgets(layout: WidgetId[], a: number, b: number): WidgetId[] {
  if (a < 0 || b < 0 || a >= layout.length || b >= layout.length) return layout
  const next = [...layout]; [next[a], next[b]] = [next[b], next[a]]; return next
}
