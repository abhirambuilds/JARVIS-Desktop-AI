// Phase 12.05, 12.06, 12.07, 12.08 — Practice bank, study packs, timed exams, and spaced-repetition planner.

import { checkLearnerAnswer } from './engineering-math.ts'

export type TopicId =
  | 'circuits'
  | 'calculus'
  | 'mechanics'
  | 'thermodynamics'
  | 'engineering-math'
  | 'programming'

export type QuestionKind = 'numerical' | 'mcq' | 'short'

export interface PracticeQuestion {
  id: string
  topic: TopicId
  difficulty: 'easy' | 'medium' | 'hard'
  marks: number
  kind: QuestionKind
  prompt: string
  hint: string
  answer: string // expression w/ unit for numerical, option string for mcq, key concept for short
  options?: string[]
  keywords?: string[]
  steps: string[]
  source?: string
  incomplete?: boolean
}

export const PRACTICE_TOPICS: Array<{ id: TopicId; label: string }> = [
  { id: 'circuits', label: 'Circuits' },
  { id: 'calculus', label: 'Calculus' },
  { id: 'mechanics', label: 'Mechanics' },
  { id: 'thermodynamics', label: 'Thermodynamics' },
  { id: 'engineering-math', label: 'Eng Math' },
  { id: 'programming', label: 'Programming' },
]

export const PRACTICE_BANK: PracticeQuestion[] = [
  {
    id: 'cir-1', topic: 'circuits', difficulty: 'easy', marks: 2, kind: 'numerical',
    prompt: 'A 10 μF capacitor ramps linearly from 5 V to 7 V in 2 ms. Find the current i.',
    hint: 'Use i = C · (ΔV / Δt) and convert μF and ms to SI.',
    answer: '10 mA',
    steps: ['ΔV = 7 V − 5 V = 2 V', 'i = (10e-6 F × 2 V) / 2e-3 s = 0.01 A = 10 mA'],
  },
  {
    id: 'cir-2', topic: 'circuits', difficulty: 'easy', marks: 2, kind: 'numerical',
    prompt: 'Find the voltage across a 150 Ω resistor carrying 40 mA.',
    hint: 'Apply Ohm’s law V = I · R.',
    answer: '6 V',
    steps: ['I = 40 mA = 0.04 A', 'V = 0.04 A × 150 Ω = 6 V'],
  },
  {
    id: 'cir-3', topic: 'circuits', difficulty: 'medium', marks: 3, kind: 'mcq',
    prompt: 'In steady-state DC, an ideal capacitor behaves like:',
    hint: 'Check i = C · dV/dt when voltage is constant.',
    options: ['An open circuit (i = 0)', 'A short circuit (V = 0)', 'A negative resistor', 'An ideal inductor'],
    answer: 'An open circuit (i = 0)',
    steps: ['Constant DC voltage means dV/dt = 0, so i = 0 while V stays held.'],
  },
  {
    id: 'cal-1', topic: 'calculus', difficulty: 'easy', marks: 2, kind: 'numerical',
    prompt: 'Evaluate the derivative of f(t) = 3t^2 + 4t at t = 2.',
    hint: 'Differentiate term by term first: f′(t) = 6t + 4.',
    answer: '16',
    steps: ['f′(t) = 6t + 4', 'f′(2) = 6(2) + 4 = 16'],
  },
  {
    id: 'cal-2', topic: 'calculus', difficulty: 'medium', marks: 3, kind: 'numerical',
    prompt: 'Evaluate the definite integral ∫₀² (3x²) dx.',
    hint: 'An antiderivative of 3x² is x³.',
    answer: '8',
    steps: ['[x³] from 0 to 2 = 2³ − 0³ = 8'],
  },
  {
    id: 'mec-1', topic: 'mechanics', difficulty: 'easy', marks: 2, kind: 'numerical',
    prompt: 'A 4 kg mass accelerates at 2.5 m/s^2. What net force acts on it?',
    hint: 'Newton’s second law: F = m · a.',
    answer: '10 N',
    steps: ['F = 4 kg × 2.5 m/s² = 10 N'],
  },
  {
    id: 'mec-2', topic: 'mechanics', difficulty: 'medium', marks: 3, kind: 'numerical',
    prompt: 'Compute the kinetic energy of a 2 kg object moving at 6 m/s.',
    hint: 'Use KE = ½ m v².',
    answer: '36 J',
    steps: ['KE = 0.5 × 2 kg × (6 m/s)² = 36 J'],
  },
  {
    id: 'thm-1', topic: 'thermodynamics', difficulty: 'easy', marks: 2, kind: 'numerical',
    prompt: 'A heat engine receives 500 J and rejects 350 J. What is its efficiency (as a decimal)?',
    hint: 'η = (Qin − Qout) / Qin.',
    answer: '0.3',
    steps: ['W = 500 J − 350 J = 150 J', 'η = 150 J / 500 J = 0.3 (30%)'],
  },
  {
    id: 'thm-2', topic: 'thermodynamics', difficulty: 'medium', marks: 3, kind: 'short',
    prompt: 'State the first law of thermodynamics for a closed system.',
    hint: 'Connect internal energy change ΔU, heat Q, and work W.',
    answer: 'ΔU = Q − W (energy is conserved)',
    keywords: ['internal energy', 'heat', 'work', 'conserved'],
    steps: ['Energy added as heat minus work done by the system equals the change in internal energy.'],
  },
  {
    id: 'eng-1', topic: 'engineering-math', difficulty: 'easy', marks: 2, kind: 'numerical',
    prompt: 'Find the determinant of [[3, 2], [1, 4]].',
    hint: 'For [[a, b], [c, d]], det = ad − bc.',
    answer: '10',
    steps: ['det = 3×4 − 2×1 = 12 − 2 = 10'],
  },
  {
    id: 'eng-2', topic: 'engineering-math', difficulty: 'medium', marks: 3, kind: 'numerical',
    prompt: 'Find the magnitude of vector (3, 4).',
    hint: 'Use √(x² + y²).',
    answer: '5',
    steps: ['√(3² + 4²) = √25 = 5'],
  },
  {
    id: 'prg-1', topic: 'programming', difficulty: 'easy', marks: 2, kind: 'mcq',
    prompt: 'What is the worst-case time complexity of binary search on a sorted array of n items?',
    hint: 'Each step halves the remaining search interval.',
    options: ['O(log n)', 'O(n)', 'O(n log n)', 'O(1)'],
    answer: 'O(log n)',
    steps: ['Halving n repeatedly reaches size 1 in log₂(n) steps.'],
  },
  {
    id: 'prg-2', topic: 'programming', difficulty: 'medium', marks: 3, kind: 'short',
    prompt: 'Why must a recursive function always include a base case?',
    hint: 'Think about termination and the call stack.',
    answer: 'To stop recursion and avoid stack overflow.',
    keywords: ['stop', 'terminate', 'base', 'stack'],
    steps: ['Without a terminating base condition, frames push onto the call stack until overflow.'],
  },
]

export function gradeQuestion(q: PracticeQuestion, response: string): {
  score: number
  max: number
  correct: boolean
  uncertain: boolean
  feedback: string
} {
  const clean = response.trim()
  if (!clean) return { score: 0, max: q.marks, correct: false, uncertain: false, feedback: 'No answer entered.' }
  if (q.kind === 'numerical') {
    const chk = checkLearnerAnswer(clean, q.answer, 0.02)
    return { score: chk.correct ? q.marks : 0, max: q.marks, correct: chk.correct, uncertain: false, feedback: chk.reason }
  }
  if (q.kind === 'mcq') {
    const ok = clean.toLowerCase() === q.answer.toLowerCase()
    return { score: ok ? q.marks : 0, max: q.marks, correct: ok, uncertain: false, feedback: ok ? 'Correct option.' : `Expected: ${q.answer}.` }
  }
  const kw = q.keywords ?? []
  const hits = kw.filter(k => clean.toLowerCase().includes(k.toLowerCase())).length
  const ratio = kw.length ? hits / kw.length : 0
  const uncertain = ratio > 0 && ratio < 0.75
  const score = ratio >= 0.75 ? q.marks : ratio >= 0.35 ? Math.round(q.marks * 0.5) : 0
  return {
    score,
    max: q.marks,
    correct: score === q.marks,
    uncertain,
    feedback: uncertain
      ? `Partial keyword match (${hits}/${kw.length}) — review manually against: ${q.answer}`
      : score === q.marks
        ? 'Short answer covers the key concepts.'
        : `Missing key ideas (${hits}/${kw.length}). Reference: ${q.answer}`,
  }
}

export interface StudyArtifact {
  id: string
  kind: 'summary' | 'formula' | 'flashcard' | 'viva'
  title: string
  body: string
  citation: string
  assumption: string
}

export function generateStudyPack(notesText: string, citation: string): StudyArtifact[] {
  const clean = notesText.trim()
  if (!clean) return []
  const sentences = clean.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(s => s.length >= 6)
  const items: StudyArtifact[] = []
  const cite = citation || 'Selected notes'

  items.push({
    id: 'sum-1',
    kind: 'summary',
    title: 'Concise summary',
    body: sentences.slice(0, 3).join(' ').slice(0, 420),
    citation: cite,
    assumption: 'Derived solely from the current selection; verify context before exam use.',
  })

  const formulaLines = sentences.filter(s => /=/.test(s) && s.length <= 120)
  formulaLines.slice(0, 6).forEach((f, idx) => {
    items.push({
      id: `frm-${idx + 1}`,
      kind: 'formula',
      title: `Formula ${idx + 1}`,
      body: f,
      citation: cite,
      assumption: 'Confirm SI units and sign convention before substituting values.',
    })
  })

  sentences.slice(0, 3).forEach((s, idx) => {
    const q = s.includes('=')
      ? `State the meaning and units of: ${s.split('=')[0].trim()} = ?`
      : `Explain this key point in your own words: "${s.slice(0, 72)}…"`
    items.push({
      id: `fc-${idx + 1}`,
      kind: 'flashcard',
      title: `Flashcard ${idx + 1}`,
      body: `Q: ${q}\nA: ${s}`,
      citation: cite,
      assumption: 'Check assumptions listed on the original slide.',
    })
  })

  items.push({
    id: 'viva-1',
    kind: 'viva',
    title: 'Viva question',
    body: `What assumption could invalidate "${(formulaLines[0] || sentences[0]).slice(0, 80)}" in practice?`,
    citation: cite,
    assumption: 'Examiners typically probe ideal-component limits and units.',
  })

  return items
}

export interface ExamAttemptState {
  id: string
  questions: PracticeQuestion[]
  answers: Record<string, string>
  hintsUsed: Record<string, boolean>
  durationSec: number
  remainingSec: number
  paused: boolean
  submitted: boolean
  savedAt: string
}

export class ExamSession {
  state: ExamAttemptState

  constructor(questions: PracticeQuestion[], durationSec = 900, saved?: ExamAttemptState) {
    this.state = saved
      ? { ...saved, answers: { ...saved.answers }, hintsUsed: { ...saved.hintsUsed } }
      : {
          id: `exam-${Date.now()}`,
          questions,
          answers: {},
          hintsUsed: {},
          durationSec,
          remainingSec: durationSec,
          paused: false,
          submitted: false,
          savedAt: new Date().toISOString(),
        }
  }

  answer(qid: string, value: string): void {
    if (this.state.submitted) return
    this.state.answers[qid] = value
    this.state.savedAt = new Date().toISOString()
  }

  useHint(qid: string): string {
    const q = this.state.questions.find(item => item.id === qid)
    if (!q) return ''
    this.state.hintsUsed[qid] = true
    this.state.savedAt = new Date().toISOString()
    return q.hint
  }

  tick(elapsedSec: number): void {
    if (this.state.paused || this.state.submitted) return
    this.state.remainingSec = Math.max(0, this.state.remainingSec - Math.max(0, elapsedSec))
    if (this.state.remainingSec === 0) this.state.submitted = true
  }

  pause(): void { this.state.paused = true; this.state.savedAt = new Date().toISOString() }
  resume(): void { if (!this.state.submitted) this.state.paused = false }

  submit() {
    this.state.submitted = true
    this.state.paused = true
    this.state.savedAt = new Date().toISOString()
    const breakdown = this.state.questions.map(q => ({
      id: q.id,
      topic: q.topic,
      ...gradeQuestion(q, this.state.answers[q.id] ?? ''),
    }))
    const score = breakdown.reduce((sum, r) => sum + r.score, 0)
    const maxScore = breakdown.reduce((sum, r) => sum + r.max, 0)
    const uncertainCount = breakdown.filter(r => r.uncertain).length
    return { score, maxScore, uncertainCount, breakdown }
  }

  serialize(): string {
    return JSON.stringify(this.state)
  }

  static restore(json: string): ExamSession {
    const parsed = JSON.parse(json) as ExamAttemptState
    return new ExamSession(parsed.questions, parsed.durationSec, parsed)
  }
}

export interface RevisionItem {
  topic: TopicId
  label: string
  dueDate: string // YYYY-MM-DD local
  intervalDays: number
  ease: number
  mistakes: number
  minutes: number
}

export function localDateIso(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number)
  const dt = new Date(y, m - 1, d, 12, 0, 0)
  dt.setDate(dt.getDate() + days)
  return localDateIso(dt)
}

export class RevisionPlanner {
  examDate: string
  dailyMinutes: number
  items: RevisionItem[]

  constructor(examDate: string, syllabus: TopicId[], dailyMinutes = 60, weakTopics: TopicId[] = [], today = localDateIso()) {
    this.examDate = examDate
    this.dailyMinutes = Math.max(15, dailyMinutes)
    this.items = syllabus.map((topic, idx) => {
      const label = PRACTICE_TOPICS.find(t => t.id === topic)?.label ?? topic
      const weak = weakTopics.includes(topic)
      return {
        topic,
        label,
        dueDate: weak ? today : addDaysIso(today, Math.min(idx, 3)),
        intervalDays: weak ? 1 : 2,
        ease: weak ? 1.8 : 2.3,
        mistakes: weak ? 1 : 0,
        minutes: weak ? Math.min(35, this.dailyMinutes) : 20,
      }
    })
  }

  review(topic: TopicId, passed: boolean, today = localDateIso()): void {
    const item = this.items.find(i => i.topic === topic)
    if (!item) return
    if (passed) {
      item.intervalDays = Math.max(1, Math.round(item.intervalDays * item.ease))
      item.ease = Math.min(3.0, Number((item.ease + 0.1).toFixed(2)))
      item.dueDate = addDaysIso(today, item.intervalDays)
    } else {
      item.mistakes += 1
      item.intervalDays = 1
      item.ease = Math.max(1.3, Number((item.ease - 0.2).toFixed(2)))
      item.dueDate = addDaysIso(today, 1)
    }
  }

  rescheduleMissed(today = localDateIso()): number {
    let moved = 0
    for (const item of this.items) {
      if (item.dueDate < today) {
        item.dueDate = today
        moved += 1
      }
    }
    return moved
  }

  todayQueue(today = localDateIso()): RevisionItem[] {
    this.rescheduleMissed(today)
    const due = this.items
      .filter(i => i.dueDate <= today)
      .sort((a, b) => b.mistakes - a.mistakes || a.intervalDays - b.intervalDays)
    const picked: RevisionItem[] = []
    let used = 0
    for (const item of due) {
      if (used + item.minutes > this.dailyMinutes && picked.length > 0) continue
      picked.push(item)
      used += item.minutes
    }
    return picked
  }

  daysUntilExam(today = localDateIso()): number {
    const [ey, em, ed] = this.examDate.split('-').map(Number)
    const [ty, tm, td] = today.split('-').map(Number)
    const diff = new Date(ey, em - 1, ed, 12).getTime() - new Date(ty, tm - 1, td, 12).getTime()
    return Math.ceil(diff / 86400000)
  }
}
