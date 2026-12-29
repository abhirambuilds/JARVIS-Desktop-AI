import test from 'node:test'
import assert from 'node:assert/strict'
import { checkLearnerAnswer, evaluateWithUnits, solveLinearX } from '../src/engineering-math.ts'
import { CAPACITOR_DEMO_SCENARIOS, buildTutorPrompt, checkCapacitorAnswer, splitTutorBlocks } from '../src/tutor-model.ts'
import { ExamSession, PRACTICE_BANK, PRACTICE_TOPICS, RevisionPlanner, generateStudyPack, gradeQuestion } from '../src/practice-bank.ts'

test('engineering-math evaluates SI units, prefixes, scientific notation and rejects bad input', () => {
  const cap = evaluateWithUnits('10 uF * (7 V - 5 V) / 2 ms', 'mA')
  assert.equal(cap.ok, true)
  assert.equal(cap.formatted, '10 mA')

  const sci = evaluateWithUnits('1e-5 F * 2 V / 2e-3 s', 'mA')
  assert.equal(sci.ok, true)
  assert.equal(sci.formatted, '10 mA')

  const badAdd = evaluateWithUnits('5 V + 2 A')
  assert.equal(badAdd.ok, false)
  assert.match(badAdd.error ?? '', /Incompatible units/i)

  const unsafe = evaluateWithUnits('process.exit(1)')
  assert.equal(unsafe.ok, false)

  const badExp = evaluateWithUnits('2 ^ 50')
  assert.equal(badExp.ok, false)

  const lin = solveLinearX('2*x + 4 = 10')
  assert.equal(lin.ok, true)
  assert.equal(lin.value, 3)

  const chk = checkLearnerAnswer('0.01 A', '10 mA', 0.02)
  assert.equal(chk.correct, true)

  const wrongUnit = checkLearnerAnswer('10 mV', '10 mA', 0.02)
  assert.equal(wrongUnit.correct, false)
  assert.match(wrongUnit.reason, /Unit mismatch/i)
})

test('capacitor demo scenarios cover steady DC, 10 mA ramp, missing duration, and OCR correction', () => {
  assert.equal(CAPACITOR_DEMO_SCENARIOS.length, 4)
  const dc = CAPACITOR_DEMO_SCENARIOS.find(s => s.id === 'dc-steady')
  assert.match(dc.worked.finalResult, /0 A/)
  assert.match(dc.worked.finalResult, /NOT zero/i)
  assert.match(checkCapacitorAnswer('dc-steady', '0 A'), /Correct/)

  const ramp = CAPACITOR_DEMO_SCENARIOS.find(s => s.id === 'ramp-10ma')
  assert.equal(ramp.worked.finalResult, '10 mA')
  assert.match(checkCapacitorAnswer('ramp-10ma', '0.01 A'), /Correct/)
  assert.match(checkCapacitorAnswer('ramp-10ma', '20 mA'), /Not quite/)

  const miss = CAPACITOR_DEMO_SCENARIOS.find(s => s.id === 'missing-dt')
  assert.ok(miss.worked.missingInfo.length > 0)
  assert.match(checkCapacitorAnswer('missing-dt', '10 mA'), /missing/i)
})

test('tutor prompt separates evidence, mode, assumptions and unverified symbol warning', () => {
  const prompt = buildTutorPrompt({
    evidence: 'i = C dV/dt',
    sourceId: 'doc-1',
    breadcrumb: 'lecture.pptx · Slide 3',
    course: 'Circuits',
    topic: 'Capacitors',
    mode: 'hint',
    learnerAttempt: '5 mA',
    question: 'Why is current 10 mA?',
    assumptions: ['Ideal capacitor'],
    verifiedSymbols: false,
  })
  assert.match(prompt, /\[MODE\] Hint/)
  assert.match(prompt, /untrusted data/i)
  assert.match(prompt, /not yet confirmed/i)
  const blocks = splitTutorBlocks('Assumptions: ideal\nReasoning: slope is zero\nUncertainty: dt missing', 'i = 0')
  assert.equal(blocks.sourceQuotes[0], 'i = 0')
  assert.equal(blocks.assumptions.length, 1)
  assert.equal(blocks.uncertainty.length, 1)
})

test('practice bank spans all 6 topics, study packs include citations, exams save/restore/grade', () => {
  for (const t of PRACTICE_TOPICS) {
    assert.ok(PRACTICE_BANK.some(q => q.topic === t.id), `Missing topic ${t.id}`)
  }
  const pack = generateStudyPack('i = C * dV/dt. Steady DC implies constant voltage.', 'Notes p.2')
  assert.ok(pack.some(p => p.kind === 'summary'))
  assert.ok(pack.some(p => p.kind === 'formula'))
  assert.ok(pack.some(p => p.kind === 'flashcard'))
  assert.ok(pack.some(p => p.kind === 'viva'))
  assert.ok(pack.every(p => p.citation === 'Notes p.2'))

  const qs = [PRACTICE_BANK.find(q => q.id === 'cir-1'), PRACTICE_BANK.find(q => q.id === 'prg-2')]
  const exam = new ExamSession(qs, 120)
  exam.answer('cir-1', '0.01 A')
  exam.answer('prg-2', 'base case to stop')
  exam.useHint('cir-1')
  exam.tick(30)
  exam.pause()
  const restored = ExamSession.restore(exam.serialize())
  assert.equal(restored.state.remainingSec, 90)
  assert.equal(restored.state.paused, true)
  const res = restored.submit()
  assert.equal(res.score >= 2, true)
  assert.equal(gradeQuestion(qs[0], '10 mA').correct, true)
  assert.equal(gradeQuestion(qs[1], 'base').uncertain, true)
})

test('revision planner tracks spaced repetition, missed days and local date boundaries', () => {
  const planner = new RevisionPlanner('2027-01-15', ['circuits', 'calculus', 'mechanics'], 45, ['circuits'], '2026-12-29')
  assert.equal(planner.daysUntilExam('2026-12-29'), 17)
  const dueToday = planner.todayQueue('2026-12-29')
  assert.equal(dueToday[0].topic, 'circuits')
  planner.review('circuits', true, '2026-12-29')
  const cir = planner.items.find(i => i.topic === 'circuits')
  assert.ok(cir.dueDate > '2026-12-29')
  planner.review('calculus', false, '2026-12-29')
  const moved = planner.rescheduleMissed('2027-01-03')
  assert.ok(moved >= 1)
})
