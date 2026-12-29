// Phase 13 — Local Retrieval Index Manager & Explicit Personal Memory panel.
import { useRef, useEffect, useState } from 'react'
import { Database, Lock, RefreshCw, Search, Shield, Trash2, X } from 'lucide-react'
import './memory-panel.css'

type DocRow = {
  doc_id: string
  title: string
  course: string
  page_count: number
  chunk_count: number
  health: string
  updated_at: number
}

type IndexStatus = {
  schemaVersion: number
  ftsAvailable: boolean
  privateMode: boolean
  diskBytes: number
  quotaBytes: number
  documentCount: number
  chunkCount: number
  documents: DocRow[]
}

type MemoryItem = {
  id: string
  text: string
  category: string
  scope: 'session' | 'saved'
  createdAt: number
  expiresAt?: number | null
}

type Hit = {
  docId: string
  chunkId: string
  title: string
  course: string
  page: number
  section: string
  text: string
  score: number
}

function headers(json = false) {
  return {
    Authorization: 'Bearer ' + location.hash.slice(1),
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  }
}

export function MemoryPanel({
  activeDoc,
  onClose, onJump,
}: {
  activeDoc?: { sourceId: string; name: string; pages: Array<{ index: number; text: string }> } | null
  onJump: (source: string, page: number, text: string) => Promise<boolean>
  onClose: () => void
}) {
  const [status, setStatus] = useState<IndexStatus | null>(null)
  const [course, setCourse] = useState('circuits')
  const [searchQ, setSearchQ] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [missingMsg, setMissingMsg] = useState('')
  const [memText, setMemText] = useState('')
  const [memApproved, setMemApproved] = useState(false)
  const [memItems, setMemItems] = useState<MemoryItem[]>([])
  const [note, setNote] = useState('')

  const revision = useRef(0)
  function clearHits() { revision.current++; setHits([]); setMissingMsg('') }
  async function refresh() {
    const [sr, mr] = await Promise.all([
      fetch('/index/status', { method: 'POST', headers: headers() }),
      fetch('/memory/recall', { method: 'POST', headers: headers(true), body: '{}' }),
    ])
    if (sr.ok) setStatus(await sr.json())
    if (mr.ok) setMemItems((await mr.json()).items ?? [])
  }

  useEffect(() => { void refresh() }, [])

  async function togglePrivate() {
    clearHits(); setMemApproved(false)
    const next = !(status?.privateMode ?? false)
    const r = await fetch('/index/private', { method: 'POST', headers: headers(true), body: JSON.stringify({ enabled: next }) })
    if (r.ok) setStatus(await r.json())
  }

  async function indexActiveDoc() {
    if (!activeDoc) return
    const r = await fetch('/index/add', {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ docId: activeDoc.sourceId, title: activeDoc.name, course, scope: 'document', pages: activeDoc.pages }),
    })
    const data = await r.json()
    setNote(data.indexed ? (data.skipped ? 'Already indexed (unchanged SHA-256).' : `Indexed ${data.chunks} chunks.`) : (data.reason || 'Skipped.'))
    await refresh()
  }

  async function runSearch() {
    clearHits()
    const id = revision.current
    const r = await fetch('/index/search', {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ query: searchQ, course: course.trim() || "general", mode: 'hybrid', topK: 5 }),
    })
    if (!r.ok) return
    const data = await r.json()
    if (id !== revision.current) return
    setHits(data.results ?? [])
    setMissingMsg(data.missingEvidence ? 'No strong supporting passage found in the local index.' : (data.ambiguousSources?.length ? `Ambiguous across: ${data.ambiguousSources.join(', ')}` : ''))
  }

  async function remember() {
    const r = await fetch('/memory/remember', {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ text: memText, scope: memApproved ? 'saved' : 'session', explicitApproval: memApproved }),
    })
    const data = await r.json()
    if (!data.ok) { setNote(data.error || 'Refused.'); return }
    setMemText(''); setMemApproved(false); setNote(memApproved ? 'Saved with explicit approval.' : 'Stored for this session only.')
    await refresh()
  }

  async function forget(id: string) {
    await fetch('/memory/forget', { method: 'POST', headers: headers(true), body: JSON.stringify({ target: id }) })
    await refresh()
  }

  async function removeDoc(docId: string) {
    clearHits()
    await fetch('/index/delete', { method: 'POST', headers: headers(true), body: JSON.stringify({ docId }) })
    await refresh()
  }

  const usedMb = ((status?.diskBytes ?? 0) / (1024 * 1024)).toFixed(2)
  const quotaMb = ((status?.quotaBytes ?? 1) / (1024 * 1024)).toFixed(0)

  return <div className="mem-mask" role="dialog" aria-label="Local index and personal memory">
    <div className="mem-shell">
      <header className="mem-head">
        <Database size={16} />
        <strong>Local Index & Memory</strong>
        <button aria-pressed={status?.privateMode} onClick={() => void togglePrivate()}>
          <Lock size={12} /> Private mode: {status?.privateMode ? 'ON' : 'OFF'}
        </button>
        <button aria-label="Close memory panel" onClick={onClose}><X size={14} /></button>
      </header>
      <div className="mem-grid">
        <section className="mem-card">
          <h4>Indexed Sources ({status?.documentCount ?? 0} docs · {status?.chunkCount ?? 0} chunks · {usedMb}/{quotaMb} MB)</h4>
          <div className="mem-row">
            <input value={course} onChange={e => {clearHits(); setCourse(e.target.value)}} placeholder="Course tag (e.g. circuits)" />
            <button disabled={!activeDoc || status?.privateMode} onClick={() => void indexActiveDoc()}>Opt-in index current doc</button>
            <button onClick={() => void fetch('/index/rebuild', { method: 'POST', headers: headers() }).then(refresh)}><RefreshCw size={12} /> Rebuild</button>
            <button onClick={() => { if (!window.confirm("Remove all indexed sources across all courses?")) return; clearHits(); void fetch('/index/clear', { method: 'POST', headers: headers() }).then(refresh) }}><Trash2 size={12} /> Clear all</button>
          </div>
          <div className="mem-list">
            {(status?.documents ?? []).map(d => <div key={d.doc_id} className="mem-item">
              <span><b>{d.title}</b> [{d.course}] · {d.chunk_count} chunks · {d.health}</span>
              <button onClick={() => void removeDoc(d.doc_id)}><Trash2 size={11} /></button>
            </div>)}
            {!(status?.documents.length) && <small>Default is transient. Opt in to index a document locally.</small>}
          </div>
          <form className="mem-row" onSubmit={e => { e.preventDefault(); void runSearch() }}>
            <input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search indexed notes (course-isolated)…" />
            <button type="submit"><Search size={12} /> Search</button>
          </form>
          {missingMsg && <div className="mem-warn">{missingMsg}</div>}
          {hits.map(h => <div key={h.chunkId} className="mem-hit">
            <button onClick={async () => {
              if (await onJump(h.docId,h.page,h.text)) onClose()
              else setNote("Reopen the original file in the reader to view this citation.")
            }}>{h.title} p.{h.page} ({h.score})</button>
            <p>{h.text.slice(0, 180)}</p>
          </div>)}
        </section>

        <section className="mem-card">
          <h4><Shield size={13} /> Personal Memory (Opt-in · No secrets/transcripts)</h4>
          <div className="mem-row">
            <input value={memText} onChange={e => {setMemApproved(false); setMemText(e.target.value)}} placeholder="Remember a preference (e.g. Prefer SI mA units)…" />
            <button onClick={() => void remember()}>Remember</button>
          </div>
          <label className="mem-check">
            <input type="checkbox" disabled={status?.privateMode} checked={memApproved} onChange={e => setMemApproved(e.target.checked)} />
            Approve saving beyond this session (unchecked = session only)
          </label>
          <div className="mem-list">
            {memItems.map(m => <div key={m.id} className="mem-item">
              <span>[{m.scope}] {m.text}</span>
              <button onClick={() => void forget(m.id)}>Forget</button>
            </div>)}
            {!memItems.length && <small>No saved preferences yet.</small>}
          </div>
        </section>
      </div>
      {note && <footer className="mem-foot">{note}</footer>}
    </div>
  </div>
}
