// Phase 16 — Typed Routine Engine & 20 Repeatable Routines (2 per app across 10 daily apps).
// Zero raw shell or arbitrary model actions. Never persists future consent for sends/shares.

export type DailyApp =
  | 'Google Search'
  | 'YouTube'
  | 'ChatGPT'
  | 'Claude'
  | 'Gmail'
  | 'WhatsApp'
  | 'File Explorer'
  | 'VS Code'
  | 'Google Calendar'
  | 'Chess.com'

export type SafeWindowOp =
  | 'focus' | 'minimize' | 'restore' | 'maximize' | 'close'
  | 'scroll' | 'navigate' | 'find' | 'switchTab' | 'zoom' | 'back'

export interface RoutineStep {
  id: string
  action: 'ensureApp' | 'search' | 'openResult' | 'preparePrompt' | 'readMessages' | 'prepareDraft' | 'openFolder' | 'locateFile' | 'openWorkspace' | 'showChanges' | 'showSchedule' | 'prepareEvent' | 'openPractice' | SafeWindowOp
  target: DailyApp
  requiresApproval?: boolean
  neverPersistConsent?: boolean
  precondition?: 'loggedIn' | 'online' | 'noUnsavedWork' | 'workspaceTrusted'
  paramKey?: string
  description: string
}

export interface Routine {
  id: string
  name: string
  app: DailyApp | 'Multi-App'
  category: 'search' | 'ai' | 'messaging' | 'files' | 'planning' | 'chess' | 'preset'
  examples: string[]
  prerequisites: string[]
  steps: RoutineStep[]
  favorite?: boolean
  enabled: boolean
}

export interface AdapterState {
  open: boolean
  loggedIn: boolean
  online: boolean
  unsavedWork: boolean
  workspaceTrusted: boolean
  unexpectedScreen: boolean
  completedSteps: Set<string>
  lastQuery?: string
  activeTab?: string
  calendarEvents?: Array<{ title: string; date: string; start: string; end: string; tz: string }>
}

export interface RoutineAdapter {
  inspect(app: DailyApp): AdapterState
  execute(step: RoutineStep, params: Record<string, string>, dryRun: boolean): { ok: boolean; status: 'done' | 'skipped' | 'paused' | 'blocked' | 'needs-approval' | 'failed'; detail: string }
}

export interface RoutineRunReport {
  routineId: string
  dryRun: boolean
  status: 'completed' | 'paused' | 'blocked' | 'needs-approval' | 'stopped' | 'failed'
  steps: Array<{ id: string; status: string; detail: string }>
  lastQuery?: string
}

export function stripPlatformSuffix(raw: string): { query: string; app?: DailyApp } {
  const trimmed = raw.trim()
  // Preserve literal quoted text untouched!
  if (/^".+"$/.test(trimmed)) return { query: trimmed.slice(1, -1) }
  const patterns: Array<[RegExp, DailyApp]> = [
    [/\s+(?:on|in|using)\s+google(?:\s+search)?$/i, 'Google Search'],
    [/\s+(?:on|in|using)\s+you ?tube$/i, 'YouTube'],
    [/\s+(?:on|in|using)\s+chat ?g ?p ?t$/i, 'ChatGPT'],
    [/\s+(?:on|in|using)\s+claude$/i, 'Claude'],
  ]
  for (const [re, app] of patterns) {
    if (re.test(trimmed)) {
      return { query: trimmed.replace(re, '').trim(), app }
    }
  }
  return { query: trimmed }
}

export const DEFAULT_ROUTINES: Routine[] = [
  // 1. Google Search (Chrome)
  { id: 'google-search', name: 'Google search', app: 'Google Search', category: 'search', enabled: true, favorite: true, examples: ['search Google for electric vehicles', 'electric vehicles on Google'], prerequisites: ['Online'], steps: [{ id: 'g1', action: 'ensureApp', target: 'Google Search', precondition: 'online', description: 'Focus Chrome' }, { id: 'g2', action: 'search', target: 'Google Search', paramKey: 'query', description: 'Run Google search' }] },
  { id: 'google-refine', name: 'Refine Google search', app: 'Google Search', category: 'search', enabled: true, examples: ['refine Google search', 'close Google search tab'], prerequisites: ['Chrome open'], steps: [{ id: 'gr1', action: 'find', target: 'Google Search', paramKey: 'query', description: 'Update search query in intended tab' }, { id: 'gr2', action: 'openResult', target: 'Google Search', paramKey: 'result', description: 'Open selected result' }] },

  // 2. YouTube
  { id: 'youtube-search', name: 'YouTube search', app: 'YouTube', category: 'search', enabled: true, favorite: true, examples: ['search YouTube for RC circuits', 'same thing on YouTube'], prerequisites: ['Online'], steps: [{ id: 'y1', action: 'ensureApp', target: 'YouTube', precondition: 'online', description: 'Open YouTube' }, { id: 'y2', action: 'search', target: 'YouTube', paramKey: 'query', description: 'Run YouTube search' }] },
  { id: 'youtube-open-result', name: 'Open YouTube result', app: 'YouTube', category: 'search', enabled: true, examples: ['open first YouTube video', 'close YouTube tab'], prerequisites: ['Search results visible'], steps: [{ id: 'yr1', action: 'openResult', target: 'YouTube', paramKey: 'result', description: 'Open chosen video result' }] },

  // 3. ChatGPT
  { id: 'chatgpt-new-prompt', name: 'ChatGPT new prompt', app: 'ChatGPT', category: 'ai', enabled: true, examples: ['ask ChatGPT to explain binary search'], prerequisites: ['Signed in', 'Approval'], steps: [{ id: 'cg1', action: 'ensureApp', target: 'ChatGPT', precondition: 'loggedIn', description: 'Open ChatGPT composer' }, { id: 'cg2', action: 'preparePrompt', target: 'ChatGPT', paramKey: 'prompt', requiresApproval: true, neverPersistConsent: true, description: 'Review & paste prompt' }] },
  { id: 'chatgpt-followup', name: 'ChatGPT context follow-up', app: 'ChatGPT', category: 'ai', enabled: true, examples: ['follow up on ChatGPT with this selection'], prerequisites: ['Active tab', 'Approval'], steps: [{ id: 'cgf1', action: 'switchTab', target: 'ChatGPT', description: 'Focus intended ChatGPT tab' }, { id: 'cgf2', action: 'preparePrompt', target: 'ChatGPT', paramKey: 'prompt', requiresApproval: true, neverPersistConsent: true, description: 'Review selected-context follow-up' }] },

  // 4. Claude
  { id: 'claude-new-prompt', name: 'Claude new prompt', app: 'Claude', category: 'ai', enabled: true, examples: ['ask Claude to review my code'], prerequisites: ['Signed in', 'Approval'], steps: [{ id: 'cl1', action: 'ensureApp', target: 'Claude', precondition: 'loggedIn', description: 'Open Claude composer' }, { id: 'cl2', action: 'preparePrompt', target: 'Claude', paramKey: 'prompt', requiresApproval: true, neverPersistConsent: true, description: 'Review & paste prompt' }] },
  { id: 'claude-followup', name: 'Claude context follow-up', app: 'Claude', category: 'ai', enabled: true, examples: ['follow up on Claude'], prerequisites: ['Active tab', 'Approval'], steps: [{ id: 'clf1', action: 'switchTab', target: 'Claude', description: 'Focus Claude tab' }, { id: 'clf2', action: 'preparePrompt', target: 'Claude', paramKey: 'prompt', requiresApproval: true, neverPersistConsent: true, description: 'Review follow-up prompt' }] },

  // 5. Gmail
  { id: 'gmail-search-read', name: 'Gmail search & read', app: 'Gmail', category: 'messaging', enabled: true, examples: ['search Gmail for assignment'], prerequisites: ['Signed in', 'Online'], steps: [{ id: 'gm1', action: 'ensureApp', target: 'Gmail', precondition: 'loggedIn', description: 'Open Gmail window' }, { id: 'gm2', action: 'readMessages', target: 'Gmail', precondition: 'online', paramKey: 'query', description: 'List matching threads (no auto read-aloud)' }] },
  { id: 'gmail-compose-reply', name: 'Gmail compose/reply', app: 'Gmail', category: 'messaging', enabled: true, examples: ['draft an email', 'reply in Gmail'], prerequisites: ['Signed in', 'Fresh approval'], steps: [{ id: 'gmc1', action: 'ensureApp', target: 'Gmail', precondition: 'loggedIn', description: 'Open Gmail composer' }, { id: 'gmc2', action: 'prepareDraft', target: 'Gmail', paramKey: 'body', requiresApproval: true, neverPersistConsent: true, description: 'Review recipient, subject, body before sending' }] },

  // 6. WhatsApp
  { id: 'whatsapp-search-read', name: 'WhatsApp search & read', app: 'WhatsApp', category: 'messaging', enabled: true, examples: ['search WhatsApp for lab'], prerequisites: ['Signed in', 'Online'], steps: [{ id: 'wa1', action: 'ensureApp', target: 'WhatsApp', precondition: 'loggedIn', description: 'Open WhatsApp window' }, { id: 'wa2', action: 'readMessages', target: 'WhatsApp', precondition: 'online', paramKey: 'query', description: 'Find chat without assuming previous active chat' }] },
  { id: 'whatsapp-compose-reply', name: 'WhatsApp compose/reply', app: 'WhatsApp', category: 'messaging', enabled: true, examples: ['send a WhatsApp message'], prerequisites: ['Signed in', 'Fresh approval'], steps: [{ id: 'wac1', action: 'ensureApp', target: 'WhatsApp', precondition: 'loggedIn', description: 'Focus verified WhatsApp chat' }, { id: 'wac2', action: 'prepareDraft', target: 'WhatsApp', paramKey: 'body', requiresApproval: true, neverPersistConsent: true, description: 'Review chat & message before sending' }] },

  // 7. File Explorer
  { id: 'explorer-open-folder', name: 'Open approved folder', app: 'File Explorer', category: 'files', enabled: true, examples: ['open projects folder in File Explorer'], prerequisites: ['Folder exists'], steps: [{ id: 'fe1', action: 'openFolder', target: 'File Explorer', paramKey: 'path', description: 'Open approved directory (handles spaces & Unicode)' }] },
  { id: 'explorer-locate-file', name: 'Locate file', app: 'File Explorer', category: 'files', enabled: true, examples: ['find report file in Explorer'], prerequisites: ['Folder accessible'], steps: [{ id: 'fe2', action: 'locateFile', target: 'File Explorer', paramKey: 'query', description: 'Locate file without moving or deleting' }] },

  // 8. VS Code
  { id: 'vscode-open-workspace', name: 'Open VS Code workspace', app: 'VS Code', category: 'files', enabled: true, examples: ['open VS Code workspace'], prerequisites: ['Never auto-trust'], steps: [{ id: 'vc1', action: 'openWorkspace', target: 'VS Code', precondition: 'workspaceTrusted', paramKey: 'path', description: 'Open workspace (trust remains user-controlled)' }] },
  { id: 'vscode-show-changes', name: 'Show changed files', app: 'VS Code', category: 'files', enabled: true, examples: ['show changed files in VS Code'], prerequisites: ['Workspace open'], steps: [{ id: 'vc2', action: 'showChanges', target: 'VS Code', precondition: 'noUnsavedWork', description: 'Open Source Control view without discarding edits' }] },

  // 9. Google Calendar
  { id: 'calendar-day-schedule', name: 'Day schedule', app: 'Google Calendar', category: 'planning', enabled: true, examples: ['show my schedule for today'], prerequisites: ['Online'], steps: [{ id: 'gc1', action: 'showSchedule', target: 'Google Calendar', precondition: 'online', paramKey: 'date', description: 'Display requested day schedule' }] },
  { id: 'calendar-prepare-event', name: 'Prepare calendar event', app: 'Google Calendar', category: 'planning', enabled: true, examples: ['schedule study session tomorrow'], prerequisites: ['Timezone & conflict check', 'Approval'], steps: [{ id: 'gc2', action: 'prepareEvent', target: 'Google Calendar', paramKey: 'title', requiresApproval: true, neverPersistConsent: true, description: 'Check timezone conflicts & review before creating' }] },

  // 10. Chess.com (human-controlled online play!)
  { id: 'chesscom-open-home', name: 'Open Chess.com', app: 'Chess.com', category: 'chess', enabled: true, examples: ['open Chess.com'], prerequisites: ['Online'], steps: [{ id: 'ch1', action: 'ensureApp', target: 'Chess.com', precondition: 'online', description: 'Open Chess.com (online play stays human-controlled)' }] },
  { id: 'chesscom-open-practice', name: 'Chess.com practice / analysis', app: 'Chess.com', category: 'chess', enabled: true, examples: ['open Chess.com puzzles', 'open Chess.com analysis'], prerequisites: ['Online'], steps: [{ id: 'ch2', action: 'openPractice', target: 'Chess.com', precondition: 'online', paramKey: 'section', description: 'Navigate to puzzles or analysis page (never drives live moves)' }] },

  // Named Presets
  { id: 'preset-workday', name: 'Start my workday', app: 'Multi-App', category: 'preset', enabled: true, favorite: true, examples: ['start my workday'], prerequisites: ['No persisted send consent'], steps: [{ id: 'pw1', action: 'ensureApp', target: 'Google Search', description: 'Ensure Chrome ready' }, { id: 'pw2', action: 'openWorkspace', target: 'VS Code', precondition: 'workspaceTrusted', description: 'Ensure VS Code open' }, { id: 'pw3', action: 'showSchedule', target: 'Google Calendar', description: 'Show today schedule' }] },
  { id: 'preset-study', name: 'Start my study setup', app: 'Multi-App', category: 'preset', enabled: true, favorite: true, examples: ['start my study setup'], prerequisites: ['No persisted send consent'], steps: [{ id: 'ps1', action: 'ensureApp', target: 'Google Search', description: 'Open study browser' }, { id: 'ps2', action: 'openFolder', target: 'File Explorer', description: 'Open lecture notes folder' }] },
]

export class RoutineEngine {
  routines: Routine[]
  lastQuery = ''
  lastApp: DailyApp | null = null
  private stopped = false

  constructor(initial: Routine[] = DEFAULT_ROUTINES) {
    this.routines = initial.map(r => ({ ...r, steps: r.steps.map(s => ({ ...s })) }))
  }

  stop(): void { this.stopped = true }
  resetStop(): void { this.stopped = false }

  searchLibrary(term: string): Routine[] {
    const q = term.trim().toLowerCase()
    if (!q) return this.routines
    return this.routines.filter(r =>
      r.name.toLowerCase().includes(q) ||
      r.app.toLowerCase().includes(q) ||
      r.examples.some(e => e.toLowerCase().includes(q)),
    )
  }

  setEnabled(id: string, enabled: boolean): boolean {
    const r = this.routines.find(x => x.id === id)
    if (!r) return false
    r.enabled = enabled
    return true
  }

  toggleFavorite(id: string): boolean {
    const r = this.routines.find(x => x.id === id)
    if (!r) return false
    r.favorite = !r.favorite
    return true
  }

  deleteRoutine(id: string): boolean {
    const idx = this.routines.findIndex(x => x.id === id)
    if (idx < 0) return false
    this.routines.splice(idx, 1)
    return true
  }

  run(id: string, adapter: RoutineAdapter, params: Record<string, string> = {}, opts: { dryRun?: boolean; approved?: boolean } = {}): RoutineRunReport {
    const routine = this.routines.find(r => r.id === id)
    if (!routine || !routine.enabled) {
      return { routineId: id, dryRun: Boolean(opts.dryRun), status: 'blocked', steps: [{ id: 'init', status: 'blocked', detail: 'Routine missing or disabled.' }] }
    }
    this.stopped = false
    const resolved = { ...params }
    if (resolved.query) {
      const stripped = stripPlatformSuffix(resolved.query)
      resolved.query = stripped.query
      this.lastQuery = stripped.query
    } else if (this.lastQuery) {
      resolved.query = this.lastQuery
    }

    const log: RoutineRunReport['steps'] = []
    for (const step of routine.steps) {
      if (this.stopped) return { routineId: id, dryRun: Boolean(opts.dryRun), status: 'stopped', steps: log, lastQuery: this.lastQuery }
      const st = adapter.inspect(step.target)
      if (st.completedSteps.has(step.id)) {
        log.push({ id: step.id, status: 'skipped', detail: 'Already completed.' })
        continue
      }
      if (st.unexpectedScreen) {
        log.push({ id: step.id, status: 'paused', detail: `Unexpected screen in ${step.target}.` })
        return { routineId: id, dryRun: Boolean(opts.dryRun), status: 'paused', steps: log, lastQuery: this.lastQuery }
      }
      if (step.precondition === 'loggedIn' && !st.loggedIn) {
        log.push({ id: step.id, status: 'blocked', detail: `${step.target} requires sign-in.` })
        return { routineId: id, dryRun: Boolean(opts.dryRun), status: 'blocked', steps: log, lastQuery: this.lastQuery }
      }
      if (step.precondition === 'online' && !st.online) {
        log.push({ id: step.id, status: 'blocked', detail: `${step.target} is offline.` })
        return { routineId: id, dryRun: Boolean(opts.dryRun), status: 'blocked', steps: log, lastQuery: this.lastQuery }
      }
      if (step.precondition === 'noUnsavedWork' && st.unsavedWork) {
        log.push({ id: step.id, status: 'paused', detail: `Unsaved work detected in ${step.target}.` })
        return { routineId: id, dryRun: Boolean(opts.dryRun), status: 'paused', steps: log, lastQuery: this.lastQuery }
      }
      if (step.precondition === 'workspaceTrusted' && !st.workspaceTrusted) {
        log.push({ id: step.id, status: 'paused', detail: 'VS Code workspace trust must be confirmed manually.' })
        return { routineId: id, dryRun: Boolean(opts.dryRun), status: 'paused', steps: log, lastQuery: this.lastQuery }
      }
      // Saved routines NEVER count as permission to send future messages/prompts/events.
      if (step.requiresApproval && !opts.approved && !opts.dryRun) {
        log.push({ id: step.id, status: 'needs-approval', detail: `Fresh approval required for ${step.description}.` })
        return { routineId: id, dryRun: false, status: 'needs-approval', steps: log, lastQuery: this.lastQuery }
      }
      const res = adapter.execute(step, resolved, Boolean(opts.dryRun))
      log.push({ id: step.id, status: res.status, detail: res.detail })
      if (!res.ok) return { routineId: id, dryRun: Boolean(opts.dryRun), status: 'failed', steps: log, lastQuery: this.lastQuery }
      this.lastApp = step.target
    }
    return { routineId: id, dryRun: Boolean(opts.dryRun), status: 'completed', steps: log, lastQuery: this.lastQuery }
  }

  matchUtterance(raw: string): { kind: 'stop' | 'routine' | 'unknown'; routineId?: string; params?: Record<string, string>; app?: DailyApp } {
    const clean = raw.trim().replace(/[.!?]+$/g, '').replace(/^(?:please |can you |could you |jarvis[,]? |friday[,]? )+/i, '').trim()
    const low = clean.toLowerCase()
    if (!low) return { kind: 'unknown' }
    if (/^(?:stop|cancel|abort|halt|never mind)$/.test(low)) return { kind: 'stop' }
    if (/^start my workday$/.test(low)) return { kind: 'routine', routineId: 'preset-workday' }
    if (/^start my study setup$/.test(low)) return { kind: 'routine', routineId: 'preset-study' }
    if (/(?:same thing|that|it) on you ?tube$/.test(low)) {
      return { kind: 'routine', routineId: 'youtube-search', params: this.lastQuery ? { query: this.lastQuery } : {}, app: 'YouTube' }
    }
    if (/(?:same thing|that|it) on google$/.test(low)) {
      return { kind: 'routine', routineId: 'google-search', params: this.lastQuery ? { query: this.lastQuery } : {}, app: 'Google Search' }
    }
    const gSearch = /^(?:search|look up|find) (?:google for )?(.+?)(?: on google)?$/i.exec(clean)
    if (gSearch && !/youtube|gmail|whatsapp|explorer|file/i.test(low)) {
      const s = stripPlatformSuffix(gSearch[1])
      this.lastQuery = s.query
      return { kind: 'routine', routineId: 'google-search', params: { query: s.query }, app: 'Google Search' }
    }
    if (/ on google$/i.test(clean)) {
      const s = stripPlatformSuffix(clean)
      this.lastQuery = s.query
      return { kind: 'routine', routineId: 'google-search', params: { query: s.query }, app: 'Google Search' }
    }
    const ySearch = /^(?:search )?you ?tube (?:for )?(.+)$/i.exec(clean)
    if (ySearch) {
      this.lastQuery = ySearch[1].trim()
      return { kind: 'routine', routineId: 'youtube-search', params: { query: this.lastQuery }, app: 'YouTube' }
    }
    if (/ on you ?tube$/i.test(clean)) {
      const s = stripPlatformSuffix(clean)
      this.lastQuery = s.query
      return { kind: 'routine', routineId: 'youtube-search', params: { query: s.query }, app: 'YouTube' }
    }
    if (/\b(?:open|launch|go to) chess\.?com (?:puzzles|analysis|practice)\b/i.test(low)) {
      return { kind: 'routine', routineId: 'chesscom-open-practice', params: { section: low.includes('analysis') ? 'analysis' : 'puzzles' }, app: 'Chess.com' }
    }
    if (/\b(?:open|launch|go to) chess\.?com\b/i.test(low)) return { kind: 'routine', routineId: 'chesscom-open-home', app: 'Chess.com' }
    if (/\b(?:ask|tell|prompt) chat ?g ?p ?t\b/i.test(low)) return { kind: 'routine', routineId: 'chatgpt-new-prompt', params: { prompt: clean }, app: 'ChatGPT' }
    if (/\bfollow up on chat ?g ?p ?t\b/i.test(low)) return { kind: 'routine', routineId: 'chatgpt-followup', app: 'ChatGPT' }
    if (/\b(?:ask|tell|prompt) claude\b/i.test(low)) return { kind: 'routine', routineId: 'claude-new-prompt', params: { prompt: clean }, app: 'Claude' }
    if (/\bfollow up on claude\b/i.test(low)) return { kind: 'routine', routineId: 'claude-followup', app: 'Claude' }
    if (/\b(?:search|check|read) gmail\b/i.test(low)) return { kind: 'routine', routineId: 'gmail-search-read', app: 'Gmail' }
    if (/\b(?:draft|compose|write|reply) (?:an? |in )?(?:email|gmail|mail)\b/i.test(low)) return { kind: 'routine', routineId: 'gmail-compose-reply', app: 'Gmail' }
    if (/\b(?:search|check|read) whatsapp\b/i.test(low)) return { kind: 'routine', routineId: 'whatsapp-search-read', app: 'WhatsApp' }
    if (/\b(?:send|compose|write|draft|reply) (?:a |in )?whatsapp\b/i.test(low)) return { kind: 'routine', routineId: 'whatsapp-compose-reply', app: 'WhatsApp' }
    if (/\b(?:open|show) (?:folder|directory) in (?:file )?explorer\b|\bopen (?:my )?projects? folder\b/i.test(low)) return { kind: 'routine', routineId: 'explorer-open-folder', app: 'File Explorer' }
    if (/\b(?:locate|find) .+ in (?:file )?explorer\b/i.test(low)) return { kind: 'routine', routineId: 'explorer-locate-file', app: 'File Explorer' }
    if (/\b(?:open|launch) vs ?code(?: workspace)?\b/i.test(low)) return { kind: 'routine', routineId: 'vscode-open-workspace', app: 'VS Code' }
    if (/\bshow changed files(?: in vs ?code)?\b/i.test(low)) return { kind: 'routine', routineId: 'vscode-show-changes', app: 'VS Code' }
    if (/\b(?:show|check|what is) (?:my )?(?:schedule|calendar)\b/i.test(low)) return { kind: 'routine', routineId: 'calendar-day-schedule', app: 'Google Calendar' }
    if (/\b(?:schedule|prepare|add) (?:a )?(?:meeting|event|study session)\b/i.test(low)) return { kind: 'routine', routineId: 'calendar-prepare-event', app: 'Google Calendar' }
    if (/\bopen (?:the )?(?:first )?youtube (?:video|result)\b/i.test(low)) return { kind: 'routine', routineId: 'youtube-open-result', app: 'YouTube' }
    if (/\b(?:refine|update) google search\b/i.test(low)) return { kind: 'routine', routineId: 'google-refine', app: 'Google Search' }
    return { kind: 'unknown' }
  }
}
