// Phase 16 — Searchable Routine Library UI (22 routines across 10 daily apps, dry-run preview, favorites, enable/disable).
import { useMemo, useState } from 'react'
import { ListChecks, Play, Search, Star, X } from 'lucide-react'
import { RoutineEngine, type Routine, type RoutineAdapter, type RoutineRunReport } from './routines'
import './routine-panel.css'

const previewAdapter: RoutineAdapter = {
  inspect: () => ({
    open: true,
    loggedIn: true,
    online: true,
    unsavedWork: false,
    workspaceTrusted: true,
    unexpectedScreen: false,
    completedSteps: new Set(),
  }),
  execute: (step, params, dryRun) => ({
    ok: true,
    status: 'done',
    detail: `${dryRun ? '[DRY RUN] ' : ''}${step.description}${params.query ? ` ("${params.query}")` : ''}`,
  }),
}

export function RoutinePanel({
  onRunCommand,
  onClose,
}: {
  onRunCommand: (text: string) => void
  onClose: () => void
}) {
  const engine = useMemo(() => new RoutineEngine(), [])
  const [query, setQuery] = useState('')
  const [ver, setVer] = useState(0)
  const [report, setReport] = useState<RoutineRunReport | null>(null)

  const list: Routine[] = useMemo(() => engine.searchLibrary(query), [engine, query, ver])

  function dryRun(id: string) {
    setReport(engine.run(id, previewAdapter, {}, { dryRun: true }))
  }

  return <div className="rt-mask" role="dialog" aria-label="Daily app routine library">
    <div className="rt-shell">
      <header className="rt-head">
        <ListChecks size={16} />
        <strong>Routine Library · {list.length} routines (10 apps)</strong>
        <button aria-label="Close routines" onClick={onClose}><X size={14} /></button>
      </header>
      <div className="rt-search">
        <Search size={13} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search apps or routines (e.g. Gmail, workday, Chess)…" />
      </div>
      <div className="rt-list">
        {list.map(r => <div key={r.id} className={'rt-item' + (r.enabled ? '' : ' is-off')}>
          <div className="rt-meta">
            <strong>{r.name} <small>({r.app})</small></strong>
            <span>{r.examples[0]}</span>
          </div>
          <div className="rt-actions">
            <button aria-label="Toggle favorite" aria-pressed={Boolean(r.favorite)} onClick={() => { engine.toggleFavorite(r.id); setVer(v => v + 1) }}>
              <Star size={12} />
            </button>
            <button onClick={() => { engine.setEnabled(r.id, !r.enabled); setVer(v => v + 1) }}>
              {r.enabled ? 'Enabled' : 'Disabled'}
            </button>
            <button disabled={!r.enabled} onClick={() => dryRun(r.id)}>Dry run</button>
            <button disabled={!r.enabled} onClick={() => { onRunCommand(r.examples[0]); onClose() }}>
              <Play size={11} /> Run
            </button>
          </div>
        </div>)}
      </div>
      {report && <footer className="rt-foot">
        <b>{report.routineId}</b> ({report.status}): {report.steps.map(s => `${s.id}→${s.detail}`).join(' · ')}
      </footer>}
    </div>
  </div>
}
