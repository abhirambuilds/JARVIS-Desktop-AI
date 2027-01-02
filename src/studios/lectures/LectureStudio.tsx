import {useEffect, useMemo, useRef, useState} from 'react'
import {
  activeSegmentAt,
  buildBoundedTutorContext,
  buildSmartSpeedMap,
  buildSpeakerQa,
  createSampleLecture,
  DoubtStore,
  exportLectureNotebookHtml,
  formatTime,
  generateChapters,
  mergeChapters,
  pairBilingualCaptions,
  parseLectureVoice,
  parseSrtOrVtt,
  searchLectures,
  splitChapter,
  type Chapter,
  type DoubtBookmark,
  type LectureRecord,
  type SlideChange,
} from './engine'
import './lecture-studio.css'

export function LectureStudio({voiceText, onNotice}: {voiceText?: {text: string; id: number} | null; onNotice?: (msg: string) => void}) {
  const sample = useMemo(() => createSampleLecture(), [])
  const [lectures, setLectures] = useState<LectureRecord[]>([sample])
  const [activeId, setActiveId] = useState(sample.id)
  const [playhead, setPlayhead] = useState(0)
  const [returnHead, setReturnHead] = useState<number | null>(null)
  const [videoUrl, setVideoUrl] = useState<string>('')
  const [query, setQuery] = useState('')
  const [smartSpeed, setSmartSpeed] = useState(false)
  const [bilingual, setBilingual] = useState(false)
  const [studentOnly, setStudentOnly] = useState(false)
  const [includePrivate, setIncludePrivate] = useState(false)
  const [privateNotes, setPrivateNotes] = useState('')
  const [doubtDraft, setDoubtDraft] = useState('')
  const [doubts, setDoubts] = useState<DoubtBookmark[]>([])
  const [roles, setRoles] = useState<Record<string, 'lecturer' | 'student' | 'unknown'>>({'Speaker A': 'lecturer', 'Speaker B': 'student'})
  const [glossary] = useState<Record<string, string>>({slip: 'slip', 'Ns': 'Ns'})
  const [chapters, setChapters] = useState<Chapter[]>(() => generateChapters(sample.duration, sample.cues))
  const [tutorView, setTutorView] = useState<{excerpt: string; citations: string[]; resumeAt: number} | null>(null)
  const [status, setStatus] = useState('Ready · Synthetic 10-minute sample loaded')
  const doubtStoreRef = useRef(new DoubtStore())
  const videoRef = useRef<HTMLVideoElement>(null)

  const active = lectures.find(l => l.id === activeId) ?? lectures[0]
  const activeIdx = activeSegmentAt(active.cues, playhead)
  const hits = useMemo(() => searchLectures(lectures, query), [lectures, query])
  const speedMap = useMemo(() => buildSmartSpeedMap(active.duration, active.cues, []), [active])
  const bilingualRes = useMemo(() => pairBilingualCaptions(active.cues, active.secondaryCues ?? [], glossary), [active, glossary])
  const speakerInfo = useMemo(() => buildSpeakerQa(active.cues, roles), [active, roles])
  const slides: SlideChange[] = useMemo(() => [
    {id: 'slide-1', index: 1, time: 0, label: 'Title & Rotating Magnetic Field', signature: 'a0', isRepeat: false},
    {id: 'slide-2', index: 2, time: 120, label: 'Rotor Slip Equation', signature: 'b1', isRepeat: false},
    {id: 'slide-3', index: 3, time: 360, label: 'Copper Loss Derivation', signature: 'c2', isRepeat: false},
  ], [])

  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl) }, [videoUrl])

  const seek = (sec: number) => {
    const clamped = Math.max(0, Math.min(active.duration, sec))
    setPlayhead(clamped)
    if (videoRef.current) videoRef.current.currentTime = clamped
  }

  const addDoubt = (qText?: string) => {
    const entry = doubtStoreRef.current.add(active.id, playhead, qText ?? doubtDraft, active.cues, slides.filter(s => s.time <= playhead).at(-1)?.label ?? 'Slide 1')
    setDoubts([...doubtStoreRef.current.items])
    setDoubtDraft('')
    setStatus(`Doubt marked at ${formatTime(entry.time)}.`)
  }

  const triggerTutor = () => {
    videoRef.current?.pause()
    const ctx = buildBoundedTutorContext(active.cues, playhead, slides.filter(s => s.time <= playhead).at(-1)?.label ?? 'Slide 1')
    setTutorView(ctx)
    setStatus(`Paused at ${formatTime(ctx.resumeAt)} — bounded context ready.`)
  }

  const exportNotebook = () => {
    const html = exportLectureNotebookHtml({
      title: active.title,
      chapters,
      slides,
      doubts,
      privateNotes,
      includePrivateNotes: includePrivate,
      recordingMissing: !videoUrl,
    })
    const blob = new Blob([html], {type: 'text/html;charset=utf-8'})
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${active.id}-notebook.html`
    a.click()
    URL.revokeObjectURL(url)
    setStatus('Exported printable A4 lecture notebook HTML.')
  }

  useEffect(() => {
    if (!voiceText?.text) return
    const cmd = parseLectureVoice(voiceText.text)
    if (!cmd) return
    if (cmd.kind === 'search' && cmd.value) { setQuery(cmd.value); onNotice?.(`Searching lectures for ${cmd.value}.`) }
    else if (cmd.kind === 'doubt') { addDoubt(); onNotice?.('Marked current moment as a doubt.') }
    else if (cmd.kind === 'tutor') { triggerTutor(); onNotice?.('Paused lecture for bounded explanation.') }
    else if (cmd.kind === 'chapters') { setChapters(prev => generateChapters(active.duration, active.cues, slides, prev)); onNotice?.('Updated chapters while preserving edits.') }
    else if (cmd.kind === 'bilingual') { setBilingual(true); onNotice?.('Showing side-by-side captions.') }
    else if (cmd.kind === 'smartSpeed') { setSmartSpeed(true); onNotice?.(`Smart speed enabled. Saves about ${Math.round(speedMap.savedSec)} seconds.`) }
    else if (cmd.kind === 'normalSpeed') { setSmartSpeed(false); onNotice?.('Returned to normal speed.') }
    else if (cmd.kind === 'speakers') { setStudentOnly(true); onNotice?.('Showing audience questions lane.') }
    else if (cmd.kind === 'export') { exportNotebook(); onNotice?.('Exported printable lecture notebook.') }
  }, [voiceText?.id])

  const loadSubtitle = async (file: File, secondary: boolean) => {
    const raw = await file.text()
    const {cues, skipped} = parseSrtOrVtt(raw)
    if (!cues.length) { setStatus(`No valid cues found in ${file.name}.`); return }
    setLectures(prev => prev.map(l => l.id === active.id ? (secondary ? {...l, secondaryCues: cues, secondaryLang: file.name} : {...l, cues, duration: Math.max(l.duration, cues.at(-1)?.end ?? l.duration)}) : l))
    if (!secondary) setChapters(prev => generateChapters(Math.max(active.duration, cues.at(-1)?.end ?? active.duration), cues, slides, prev))
    setStatus(`Imported ${cues.length} cues (${skipped} skipped) from ${file.name}.`)
  }

  return <div className="lec-studio" data-studio="lectures">
    <div className="lec-bar">
      <label className="studio-btn">Load video/audio
        <input type="file" accept="video/*,audio/*" hidden onChange={e => {
          const f = e.target.files?.[0]; if (!f) return
          if (videoUrl) URL.revokeObjectURL(videoUrl)
          setVideoUrl(URL.createObjectURL(f))
          setStatus(`Loaded local media: ${f.name}`)
        }}/>
      </label>
      <label className="studio-btn">Import SRT/VTT
        <input type="file" accept=".srt,.vtt" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void loadSubtitle(f, false) }}/>
      </label>
      <label className="studio-btn">2nd language track
        <input type="file" accept=".srt,.vtt" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void loadSubtitle(f, true) }}/>
      </label>
      <button onClick={() => setSmartSpeed(v => !v)} aria-pressed={smartSpeed}>{smartSpeed ? `Smart speed (${Math.round(speedMap.savedSec)}s saved)` : 'Smart speed'}</button>
      <button onClick={() => setBilingual(v => !v)} aria-pressed={bilingual}>Bilingual</button>
      <button onClick={() => setStudentOnly(v => !v)} aria-pressed={studentOnly}>Audience Qs</button>
      <button onClick={exportNotebook}>Export A4 HTML</button>
    </div>
    <p className="lec-note" role="status">{status} · Playhead: {formatTime(playhead)} / {formatTime(active.duration)}{returnHead !== null && <button style={{marginLeft:8}} onClick={() => { seek(returnHead); setReturnHead(null) }}>Back to {formatTime(returnHead)}</button>}</p>
    <div className="lec-bar">
      <input type="search" aria-label="Search spoken lectures" placeholder="Search across lectures (e.g. slip)…" value={query} onChange={e => setQuery(e.target.value)}/>
      <input type="text" aria-label="Doubt question" placeholder="Mark a doubt at current time…" value={doubtDraft} onChange={e => setDoubtDraft(e.target.value)}/>
      <button onClick={() => addDoubt()}>Mark doubt</button>
      <button onClick={triggerTutor}>Pause &amp; explain</button>
    </div>

    {query.trim() && <div className="lec-card">
      <h3>Search hits ({hits.length})</h3>
      {hits.length === 0 ? <p className="lec-note">No matches found (zero timestamps fabricated).</p> : hits.map(h => (
        <div key={h.cueId} className="lec-bar">
          <button onClick={() => { setReturnHead(playhead); seek(h.start) }}>Jump {formatTime(h.start)}</button>
          <button onClick={() => { setReturnHead(playhead); seek(h.playFrom) }}>−10s</button>
          <span className="lec-note">{h.lectureTitle}: {h.excerpt}</span>
        </div>
      ))}
    </div>}

    <div className="lec-grid">
      <div className="lec-card">
        <h3>Player &amp; Synced Transcript</h3>
        {videoUrl && <video ref={videoRef} className="lec-video" src={videoUrl} controls onTimeUpdate={e => setPlayhead(e.currentTarget.currentTime)}/>}
        <input type="range" min={0} max={active.duration} value={Math.min(active.duration, playhead)} onChange={e => seek(Number(e.target.value))} aria-label="Lecture playhead" style={{width:'100%'}}/>
        <div className="lec-cues">
          {(bilingual ? bilingualRes.rows.map((r, i) => ({id: active.cues[i].id, start: r.start, text: `${r.primary}${r.secondary ? `  |  ${r.secondary}` : '  [secondary track missing]'}`, speaker: active.cues[i].speaker})) : active.cues)
            .filter(c => !studentOnly || roles[c.speaker ?? 'Speaker A'] === 'student')
            .map((cue, idx) => (
              <button key={cue.id} className={'lec-cue' + (idx === activeIdx ? ' active' : '')} onClick={() => seek(cue.start)}>
                <b>{formatTime(cue.start)}</b>{cue.speaker ? `[${cue.speaker}] ` : ''}{cue.text}
              </button>
            ))}
        </div>
        {bilingual && bilingualRes.modelStatus === 'missing-model' && <p className="lec-note">Offline translation pack not installed — showing original transcript cleanly.</p>}
      </div>

      <div style={{display:'grid', gap:12}}>
        <div className="lec-card">
          <h3>Chapters ({chapters.length})</h3>
          <button onClick={() => setChapters(prev => generateChapters(active.duration, active.cues, slides, prev))}>Regenerate (keep edits)</button>
          <div className="lec-chips">{chapters.map(c => (
            <div key={c.id} className="lec-bar" style={{width:'100%'}}>
              <button onClick={() => seek(c.start)}>{formatTime(c.start)} {c.title}</button>
              <button onClick={() => setChapters(prev => splitChapter(prev, c.id, Math.round((c.start + c.end) / 2)))}>Split</button>
              <button onClick={() => setChapters(prev => mergeChapters(prev, c.id))}>Merge</button>
            </div>
          ))}</div>
        </div>

        <div className="lec-card">
          <h3>Doubts ({doubts.length}) &amp; Speaker Lanes ({speakerInfo.lanes.join(', ')})</h3>
          {doubts.map(d => (
            <div key={d.id} className="lec-bar">
              <button onClick={() => seek(d.time)}>{formatTime(d.time)}</button>
              <span className="lec-note">[{d.status}] {d.question}</span>
              <button onClick={() => { doubtStoreRef.current.setStatus(d.id, d.status === 'open' ? 'resolved' : 'open'); setDoubts([...doubtStoreRef.current.items]) }}>{d.status === 'open' ? 'Resolve' : 'Reopen'}</button>
            </div>
          ))}
          <div className="lec-chips">{speakerInfo.lanes.map(l => (
            <button key={l} onClick={() => setRoles(r => ({...r, [l]: r[l] === 'lecturer' ? 'student' : 'lecturer'}))}>{l}: {roles[l] ?? 'unknown'}</button>
          ))}</div>
          {tutorView && <div style={{marginTop:8}}>
            <p className="lec-note"><strong>Bounded Tutor ({tutorView.citations.join(' ')}):</strong></p>
            <pre className="lec-note" style={{whiteSpace:'pre-wrap'}}>{tutorView.excerpt || 'No cues before this timestamp.'}</pre>
            <button onClick={() => { seek(tutorView.resumeAt); setTutorView(null); void videoRef.current?.play().catch(() => {}) }}>Resume at {formatTime(tutorView.resumeAt)}</button>
          </div>}
          <label className="lec-note" style={{display:'block', marginTop:8}}>
            <input type="checkbox" checked={includePrivate} onChange={e => setIncludePrivate(e.target.checked)}/> Include personal notes in export
          </label>
          <input type="text" placeholder="Optional private notes…" value={privateNotes} onChange={e => setPrivateNotes(e.target.value)} style={{width:'100%'}}/>
        </div>
      </div>
    </div>
  </div>
}
