// Phase 12 — Engineering tutor, worked problem, practice sets, study pack, timed exam & revision planner.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookMarked, Calculator, Check, ClipboardCheck, Clock, HelpCircle,
  Play, Pause, Printer, RotateCcw, Send, Sparkles, Trash2, Undo2, Volume2,
} from 'lucide-react'
import { checkLearnerAnswer, evaluateWithUnits } from './engineering-math'
import {
  CAPACITOR_DEMO_SCENARIOS, TUTOR_MODES, checkCapacitorAnswer, splitTutorBlocks,
  type CapacitorScenario, type TutorMode, type WorkedProblem,
} from './tutor-model'
import {
  ExamSession, PRACTICE_BANK, PRACTICE_TOPICS, RevisionPlanner,
  generateStudyPack, gradeQuestion, localDateIso,
  type StudyArtifact, type TopicId,
} from './practice-bank'
import './tutor-panel.css'

export type TutorTab = 'tutor' | 'worked' | 'practice' | 'pack' | 'exam' | 'planner'

const SYMBOLS = ['μ', 'Ω', '−', '²', '³', '₀', '₁', 'Δ', 'π', '≈']
const EXAM_STORAGE_KEY = 'jarvis-p12-exam-draft'

export function TutorPanel({
  editedText,
  onChangeEvidence,
  breadcrumb,
  warnings,
  hits,
  onSelectHit,
  onUndo,
  question,
  onChangeQuestion,
  answer,
  busy,
  onAsk,
  onReadAloud,
  onStartFocus,
  bookmarks,
  onJumpBookmark,
}: {
  editedText: string
  onChangeEvidence: (next: string) => void
  breadcrumb: string
  warnings: string[]
  hits: Array<{ index: number; page: number; snippet: string }>
  onSelectHit: (hit: { index: number; page: number; snippet: string }) => void
  onUndo: () => void
  question: string
  onChangeQuestion: (next: string) => void
  answer: string
  busy: string
  onAsk: (q: string, mode: TutorMode, attempt: string, speak: boolean) => void
  onReadAloud: (text: string) => void
  onStartFocus: () => void
  bookmarks: Array<{ id: string; page: number; label: string }>
  onJumpBookmark: (page: number) => void
}) {
  const [tab, setTab] = useState<TutorTab>('tutor')
  const [mode, setMode] = useState<TutorMode>('explain')
  const [attempt, setAttempt] = useState('')
  const [demoId, setDemoId] = useState<CapacitorScenario['id']>('dc-steady')
  const [mathExpr, setMathExpr] = useState('10 uF * (7 V - 5 V) / 2 ms')
  const [mathExpected, setMathExpected] = useState('10 mA')
  const [topic, setTopic] = useState<TopicId>('circuits')
  const [practiceIdx, setPracticeIdx] = useState(0)
  const [practiceInput, setPracticeInput] = useState('')
  const [showHint, setShowHint] = useState(false)
  const [practiceVerdict, setPracticeVerdict] = useState('')
  const [pack, setPack] = useState<StudyArtifact[]>([])
  const [editingPackId, setEditingPackId] = useState<string | null>(null)
  const [examTopics, setExamTopics] = useState<TopicId[]>(['circuits', 'calculus'])
  const [examSession, setExamSession] = useState<ExamSession | null>(() => {
    try {
      const saved = sessionStorage.getItem(EXAM_STORAGE_KEY)
      return saved ? ExamSession.restore(saved) : null
    } catch { return null }
  })
  const [examTick, setExamTick] = useState(0)
  const [examResult, setExamResult] = useState<ReturnType<ExamSession['submit']> | null>(null)
  const [examDate, setExamDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 14)
    return localDateIso(d)
  })
  const [dailyMinutes, setDailyMinutes] = useState(60)
  const [plannerVersion, setPlannerVersion] = useState(0)
  const plannerRef = useRef(new RevisionPlanner(examDate, ['circuits', 'calculus', 'mechanics', 'thermodynamics'], dailyMinutes, ['circuits']))

  const activeDemo = CAPACITOR_DEMO_SCENARIOS.find(s => s.id === demoId) ?? CAPACITOR_DEMO_SCENARIOS[0]
  const worked: WorkedProblem = activeDemo.worked
  const blocks = useMemo(() => splitTutorBlocks(answer, editedText), [answer, editedText])
  const mathEval = useMemo(() => evaluateWithUnits(mathExpr), [mathExpr])
  const mathCheck = useMemo(() => mathExpected.trim() ? checkLearnerAnswer(mathExpr, mathExpected, 0.02) : null, [mathExpr, mathExpected])

  const topicQuestions = useMemo(() => PRACTICE_BANK.filter(q => q.topic === topic), [topic])
  const curQ = topicQuestions[practiceIdx % Math.max(1, topicQuestions.length)]

  useEffect(() => {
    if (!examSession || examSession.state.paused || examSession.state.submitted) return
    const timer = window.setInterval(() => {
      examSession.tick(1)
      setExamTick(v => v + 1)
      try { sessionStorage.setItem(EXAM_STORAGE_KEY, examSession.serialize()) } catch {}
      if (examSession.state.submitted) setExamResult(examSession.submit())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [examSession, examTick])

  function startExam() {
    const qs = PRACTICE_BANK.filter(q => examTopics.includes(q.topic)).slice(0, 6)
    const next = new ExamSession(qs.length ? qs : PRACTICE_BANK.slice(0, 4), 600)
    setExamSession(next)
    setExamResult(null)
    try { sessionStorage.setItem(EXAM_STORAGE_KEY, next.serialize()) } catch {}
  }

  function persistExam(s: ExamSession) {
    try { sessionStorage.setItem(EXAM_STORAGE_KEY, s.serialize()) } catch {}
    setExamTick(v => v + 1)
  }

  function buildPack() {
    const src = editedText.trim() || activeDemo.slideLine
    setPack(generateStudyPack(src, breadcrumb || activeDemo.label))
  }

  function printFormulaSheet() {
    const sheet = pack.filter(p => p.kind === 'formula' || p.kind === 'summary')
    if (!sheet.length) return
    const lines = sheet.map(s => `${s.title} (${s.citation})\n${s.body}\nAssumption: ${s.assumption}`).join('\n\n')
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'jarvis-formula-sheet.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  function rebuildPlanner(date = examDate, mins = dailyMinutes) {
    plannerRef.current = new RevisionPlanner(date, ['circuits', 'calculus', 'mechanics', 'thermodynamics', 'engineering-math', 'programming'], mins, ['circuits'])
    setPlannerVersion(v => v + 1)
  }

  const queue = plannerRef.current.todayQueue()
  const daysLeft = plannerRef.current.daysUntilExam()

  return <aside className="sr-tutor tp-root">
    <nav className="tp-tabs" aria-label="Engineering tutor tools">
      <button aria-pressed={tab === 'tutor'} onClick={() => setTab('tutor')}><Sparkles size={12} /> Tutor</button>
      <button aria-pressed={tab === 'worked'} onClick={() => setTab('worked')}><Calculator size={12} /> Worked</button>
      <button aria-pressed={tab === 'practice'} onClick={() => setTab('practice')}><HelpCircle size={12} /> Practice</button>
      <button aria-pressed={tab === 'pack'} onClick={() => setTab('pack')}><BookMarked size={12} /> Pack</button>
      <button aria-pressed={tab === 'exam'} onClick={() => setTab('exam')}><ClipboardCheck size={12} /> Exam</button>
      <button aria-pressed={tab === 'planner'} onClick={() => setTab('planner')}><Clock size={12} /> Plan</button>
    </nav>

    {tab === 'tutor' && <>
      <div className="sr-tutor-head">
        <span>Selected evidence</span>
        <button title="Undo selection" onClick={onUndo}><Undo2 size={12} /> Undo</button>
      </div>
      <textarea
        value={editedText}
        onChange={e => onChangeEvidence(e.target.value)}
        placeholder="Highlight text in the PDF, click a slide block, load the Capacitor demo, or press OCR…"
        aria-label="Selected evidence text"
      />
      <div className="sr-sym-bar">
        {SYMBOLS.map(s => <button key={s} onClick={() => onChangeEvidence(editedText + s)} title={`Insert ${s}`}>{s}</button>)}
      </div>
      {warnings.length > 0 && <div className="sr-warn">{warnings[0]}</div>}

      {hits.length > 1 && <div className="sr-hits">
        <strong>{hits.length} matches — pick one:</strong>
        <div>{hits.slice(0, 8).map(h => <button key={h.index} onClick={() => onSelectHit(h)}>#{h.index} p.{h.page}: {h.snippet.slice(0, 28)}</button>)}</div>
      </div>}

      <div className="tp-modes" role="group" aria-label="Tutor response mode">
        {TUTOR_MODES.map(m => <button key={m.id} aria-pressed={mode === m.id} onClick={() => {
          setMode(m.id)
          if (m.id === 'repeat' && answer) onReadAloud(answer.slice(0, 400))
        }}>{m.label}</button>)}
      </div>

      <input
        className="tp-attempt"
        value={attempt}
        onChange={e => setAttempt(e.target.value)}
        placeholder="Your attempt (optional, used by Check answer)…"
        aria-label="Learner attempt"
      />

      <form className="sr-ask" onSubmit={e => { e.preventDefault(); onAsk(question, mode, attempt, true) }}>
        <input value={question} onChange={e => onChangeQuestion(e.target.value)} aria-label="Question about selection" />
        <button type="submit" disabled={Boolean(busy)}><Send size={13} /> Ask</button>
      </form>

      <div className="sr-answer" aria-live="polite">
        {answer ? <>
          {blocks.sourceQuotes.length > 0 && <div className="tp-blk tp-quote"><b>Source</b> {blocks.sourceQuotes[0]}</div>}
          {blocks.assumptions.length > 0 && <div className="tp-blk tp-assump"><b>Assumptions</b> {blocks.assumptions.join(' ')}</div>}
          <div className="tp-blk">{blocks.derivedReasoning.join('\n') || answer}</div>
          {blocks.uncertainty.length > 0 && <div className="tp-blk tp-uncert"><b>Uncertainty</b> {blocks.uncertainty.join(' ')}</div>}
        </> : (busy || 'Source-grounded explanation appears here. Choose Hint, Explain, Derive, Solve, or Check answer.')}
      </div>
      {answer && <button className="sr-speak" onClick={() => onReadAloud(answer.slice(0, 400))}><Volume2 size={13} /> Read aloud</button>}
      {bookmarks.length > 0 && <div className="sr-bookmarks">
        <strong>Bookmarks</strong>
        {bookmarks.map(bm => <button key={bm.id} onClick={() => onJumpBookmark(bm.page)}>p.{bm.page} · {bm.label}</button>)}
      </div>}
    </>}

    {tab === 'worked' && <div className="tp-scroll">
      <div className="tp-row-wrap">
        {CAPACITOR_DEMO_SCENARIOS.map(s => <button key={s.id} aria-pressed={demoId === s.id} onClick={() => {
          setDemoId(s.id)
          onChangeEvidence(s.slideLine)
          onChangeQuestion(s.question)
        }}>{s.label}</button>)}
      </div>
      <div className="tp-card">
        <h4>{worked.title}</h4>
        <p><b>Givens:</b> {worked.givens.join(' · ')}</p>
        <p><b>Unknowns:</b> {worked.unknowns.join(' · ')}</p>
        <p><b>Diagram:</b> {worked.diagramNote}</p>
        <p><b>Assumptions:</b> {worked.assumptions.join(' · ')}</p>
        <p><b>Formula:</b> <code>{worked.formula}</code></p>
        <p><b>Substitutions:</b> {worked.substitutions.join(' → ')}</p>
        <p><b>Units:</b> {worked.unitTransforms.join(' | ')}</p>
        <p className="tp-final"><b>Result:</b> {worked.finalResult}</p>
        {worked.missingInfo.length > 0 && <div className="sr-warn">{worked.missingInfo.join(' ')}</div>}
        <ul className="tp-claims">
          {worked.claims.map((c, i) => <li key={i} className={c.checked ? 'ok' : ''}>
            <Check size={11} /> [{c.basis}] {c.text}
          </li>)}
        </ul>
      </div>
      <div className="tp-card">
        <h4>Safe SI Unit Calculator</h4>
        <input value={mathExpr} onChange={e => setMathExpr(e.target.value)} aria-label="Expression with units" />
        <input value={mathExpected} onChange={e => setMathExpected(e.target.value)} placeholder="Expected answer (optional)" aria-label="Expected answer" />
        <div className={mathEval.ok ? 'tp-ok' : 'sr-warn'}>
          {mathEval.ok ? `${mathEval.formatted} (SI: ${mathEval.si})` : mathEval.error}
        </div>
        {mathCheck && <small className={mathCheck.correct ? 'tp-ok-txt' : 'tp-err-txt'}>{mathCheck.reason}</small>}
      </div>
      <div className="tp-card">
        <h4>Check Capacitor Demo Attempt</h4>
        <div className="sr-ask">
          <input value={attempt} onChange={e => setAttempt(e.target.value)} placeholder="e.g. 10 mA or 0 A" />
          <button onClick={() => setPracticeVerdict(checkCapacitorAnswer(demoId, attempt))}>Check</button>
        </div>
        {practiceVerdict && <small>{practiceVerdict}</small>}
      </div>
    </div>}

    {tab === 'practice' && curQ && <div className="tp-scroll">
      <div className="tp-row-wrap">
        {PRACTICE_TOPICS.map(t => <button key={t.id} aria-pressed={topic === t.id} onClick={() => {
          setTopic(t.id); setPracticeIdx(0); setPracticeInput(''); setShowHint(false); setPracticeVerdict('')
        }}>{t.label}</button>)}
      </div>
      <div className="tp-card">
        <small>{curQ.difficulty.toUpperCase()} · {curQ.marks} marks · {curQ.kind}</small>
        <p>{curQ.prompt}</p>
        {curQ.options ? <div className="tp-row-wrap">
          {curQ.options.map(opt => <button key={opt} aria-pressed={practiceInput === opt} onClick={() => setPracticeInput(opt)}>{opt}</button>)}
        </div> : <input value={practiceInput} onChange={e => setPracticeInput(e.target.value)} placeholder="Attempt first (include units for numericals)…" />}
        <div className="tp-row-wrap">
          <button onClick={() => setShowHint(true)}>Show hint</button>
          <button onClick={() => {
            const res = gradeQuestion(curQ, practiceInput)
            setPracticeVerdict(`${res.score}/${res.max}: ${res.feedback}`)
          }}>Check answer</button>
          <button onClick={() => { setPracticeIdx(v => v + 1); setPracticeInput(''); setShowHint(false); setPracticeVerdict('') }}>Next</button>
        </div>
        {showHint && <p className="tp-hint">Hint: {curQ.hint}</p>}
        {practiceVerdict && <p className="tp-final">{practiceVerdict}</p>}
      </div>
    </div>}

    {tab === 'pack' && <div className="tp-scroll">
      <div className="tp-row-wrap">
        <button onClick={buildPack}><Sparkles size={12} /> Generate from selection</button>
        <button disabled={!pack.length} onClick={printFormulaSheet}><Printer size={12} /> Export formula sheet</button>
      </div>
      {!pack.length && <p className="tp-muted">Click “Generate from selection” to create a summary, formula sheet, flashcards, and viva question with citations.</p>}
      {pack.map(item => <div key={item.id} className="tp-card">
        <div className="tp-card-head">
          <strong>{item.title}</strong>
          <span>
            <button onClick={() => setEditingPackId(editingPackId === item.id ? null : item.id)}>Edit</button>
            <button aria-label="Remove item" onClick={() => setPack(p => p.filter(x => x.id !== item.id))}><Trash2 size={11} /></button>
          </span>
        </div>
        {editingPackId === item.id
          ? <textarea value={item.body} onChange={e => setPack(p => p.map(x => x.id === item.id ? { ...x, body: e.target.value } : x))} />
          : <pre className="tp-pre">{item.body}</pre>}
        <small>Source: {item.citation} · Assumption: {item.assumption}</small>
      </div>)}
    </div>}

    {tab === 'exam' && <div className="tp-scroll" data-tick={examTick}>
      {!examSession ? <div className="tp-card">
        <h4>Timed Exam</h4>
        <div className="tp-row-wrap">
          {PRACTICE_TOPICS.map(t => <button key={t.id} aria-pressed={examTopics.includes(t.id)} onClick={() =>
            setExamTopics(prev => prev.includes(t.id) ? prev.filter(x => x !== t.id) : [...prev, t.id])
          }>{t.label}</button>)}
        </div>
        <button className="sr-primary" onClick={startExam}><Play size={12} /> Start 10-minute exam</button>
      </div> : <>
        <div className="tp-card-head">
          <strong>{Math.floor(examSession.state.remainingSec / 60)}:{String(examSession.state.remainingSec % 60).padStart(2, '0')}</strong>
          <span className="tp-row-wrap">
            {!examSession.state.submitted && <button onClick={() => {
              examSession.state.paused ? examSession.resume() : examSession.pause()
              persistExam(examSession)
            }}>{examSession.state.paused ? <><Play size={11} /> Resume</> : <><Pause size={11} /> Pause</>}</button>}
            {!examSession.state.submitted && <button onClick={() => {
              const r = examSession.submit()
              setExamResult(r)
              persistExam(examSession)
            }}>Submit</button>}
            <button onClick={() => {
              sessionStorage.removeItem(EXAM_STORAGE_KEY)
              setExamSession(null); setExamResult(null)
            }}><RotateCcw size={11} /> New</button>
          </span>
        </div>
        {examSession.state.questions.map((q, idx) => <div key={q.id} className="tp-card">
          <small>Q{idx + 1} · {q.topic} · {q.marks} marks</small>
          <p>{q.prompt}</p>
          {q.options ? <div className="tp-row-wrap">
            {q.options.map(opt => <button key={opt} aria-pressed={examSession.state.answers[q.id] === opt} onClick={() => { examSession.answer(q.id, opt); persistExam(examSession) }}>{opt}</button>)}
          </div> : <input value={examSession.state.answers[q.id] ?? ''} onChange={e => { examSession.answer(q.id, e.target.value); persistExam(examSession) }} placeholder="Answer…" />}
          <button onClick={() => { examSession.useHint(q.id); persistExam(examSession) }}>Hint</button>
          {examSession.state.hintsUsed[q.id] && <p className="tp-hint">{q.hint}</p>}
        </div>)}
        {examResult && <div className="tp-card">
          <h4>Score: {examResult.score} / {examResult.maxScore}{examResult.uncertainCount ? ` (${examResult.uncertainCount} uncertain — review manually)` : ''}</h4>
          {examResult.breakdown.map(b => <small key={b.id}>{b.id}: {b.score}/{b.max} — {b.feedback}<br /></small>)}
        </div>}
      </>}
    </div>}

    {tab === 'planner' && <div className="tp-scroll" data-v={plannerVersion}>
      <div className="tp-card">
        <h4>Revision Planner · {daysLeft} days to exam</h4>
        <div className="tp-row-wrap">
          <input type="date" value={examDate} onChange={e => { setExamDate(e.target.value); rebuildPlanner(e.target.value, dailyMinutes) }} />
          <input type="number" min={15} max={480} value={dailyMinutes} onChange={e => {
            const m = Math.max(15, Number(e.target.value) || 60)
            setDailyMinutes(m); rebuildPlanner(examDate, m)
          }} aria-label="Daily study minutes" />
          <button onClick={() => { plannerRef.current.rescheduleMissed(); setPlannerVersion(v => v + 1) }}>Reschedule missed</button>
          <button onClick={onStartFocus}><Clock size={11} /> Start focus</button>
        </div>
      </div>
      {queue.map(item => <div key={item.topic} className="tp-card">
        <div className="tp-card-head">
          <strong>{item.label} ({item.minutes} min)</strong>
          <span>
            <button onClick={() => { plannerRef.current.review(item.topic, true); setPlannerVersion(v => v + 1) }}>Got it</button>
            <button onClick={() => { plannerRef.current.review(item.topic, false); setPlannerVersion(v => v + 1) }}>Missed</button>
          </span>
        </div>
        <small>Due: {item.dueDate} · Interval: {item.intervalDays}d · Mistakes: {item.mistakes}</small>
      </div>)}
    </div>}
  </aside>
}
