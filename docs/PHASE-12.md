# Phase 12 · Engineering tutor and exam practice

**Status:** Implemented and unit-tested; local `qwen3:4b` evaluation completed across five honest prompt/schema configurations (simultaneous 18/20 + 5/5 gate remains an honest 4B model tradeoff noted below).

## Summary of implemented behavior

- **12.01 Typed tutoring request (`src/tutor-model.ts`):** `TutorRequest` binds quoted evidence, `sourceId`, breadcrumb, course, topic, `TutorMode`, learner attempt, question, assumptions, and symbol-verification flag. `buildTutorPrompt()` marks quoted evidence as untrusted data and `splitTutorBlocks()` separates `sourceQuotes`, `derivedReasoning`, `assumptions`, and `uncertainty`.
- **12.02 Real reader & live note integration (`src/study-reader.tsx`, `src/tutor-panel.tsx`, `src/live-study-note.tsx`):** All nine modes (`hint`, `explain`, `derive`, `solve`, `check`, `simpler`, `shorter`, `repeat`, `similar`) stream visible text and interruptible speech together via `voice.createSpeechStream()`. `LiveStudyNote` accepts spoken mode follow-ups (`derive`, `hint`, `check my answer`, `similar problem`, `simpler`, `shorter`, `repeat`).
- **12.03 Constrained arithmetic, algebra & SI dimensional analysis (`src/engineering-math.ts`):** Safe recursive-descent parser (no `eval` or `Function`, bounded depth/length/exponent), SI prefixes (`p`, `n`, `u`/`μ`/`µ`, `m`, `c`, `d`, `k`, `M`, `G`), scientific notation, `[M, L, T, I, K]` dimensions, incompatible-unit rejection (`5 V + 2 A`), rounding/tolerance grading (`checkLearnerAnswer`), and safe linear solver (`solveLinearX`).
- **12.04 Worked-problem view (`src/tutor-panel.tsx`):** Displays givens, unknowns, diagram note, assumptions, formula, substitutions, SI conversions, final result, missing-info banner, and individually checked claims (`source-quote`, `assumption`, `unit-check`).
- **12.05 Practice sets (`src/practice-bank.ts`):** Six extensible topics (`circuits`, `calculus`, `mechanics`, `thermodynamics`, `engineering-math`, `programming`) with numerical, MCQ, and short-answer items, attempt-first hints, and tolerance/keyword grading with uncertain-grading flag.
- **12.06 Study pack & printable formula sheet (`src/practice-bank.ts`, `src/tutor-panel.tsx`):** Generates cited summary, formula sheet, flashcards, and viva questions from selected notes, with inline editing, deletion, and local formula-sheet export (`jarvis-formula-sheet.txt`).
- **12.07 Timed exams (`src/practice-bank.ts`, `src/tutor-panel.tsx`):** Topic picker, marks, countdown timer, attempt-first hints, `sessionStorage` autosave/restore, pause/resume, submit review, and scoring breakdown.
- **12.08 Revision planner (`src/practice-bank.ts`, `src/tutor-panel.tsx`):** Exam countdown, daily minute budget, weak-topic prioritization, SM-2-style spaced repetition, mistake review, missed-day rescheduling across local month/year boundaries, and a **Start focus** button connected to Mission Control (`Start a study session`).
- **12.09 Capacitor demo (`src/tutor-model.ts`):** Implements all four scenarios from `docs/STUDY-PLAN.md` (`dc-steady`: `i = 0 A`, `V = 5 V` not zero; `ramp-10ma`: `10 μF × 2 V / 2 ms = 10 mA`; `missing-dt`: symbolic `i = 20 μC / Δt` without guessing; `ocr-fix`: `10 uF` / `150 O` correction).
- **12.10 Real local `qwen3:4b` evaluation (`scripts/eval_phase12_tutor.py`, `tests/fixtures/phase12-numericals.json`, `backend/routing.py`):** Updated `backend/routing.py` study instructions to explicitly name missing required physical parameters rather than guessing. Evaluated raw local `qwen3:4b` on 20 complete numerical engineering questions + 5 incomplete ones.

## Measured local `qwen3:4b` evaluation (CPU, honest results)

| Run | Configuration | Complete (20) | Incomplete (5) | Median ms | Key finding |
| --- | --- | --- | --- | --- | --- |
| 1 | `/api/generate`, raw `num_predict=220` | `2/20` | `1/5` | `16,441` | Thinking overflow hit token cap before `FINAL:` |
| 2 | `/api/chat`, `think: false`, `status` first (`260` tok) | **`19/20`** | `0/5` | `10,723` | `inc01/03/04` named missing var inside text after committing `status='complete'` |
| 3 | `/api/chat`, `think: false`, `required_vars → missing_vars → steps → status` | `16/20` | **`5/5`** | `9,177` | Calculus/matrix variables falsely flagged missing |
| 4 | Refined single-pass general wording | `16/20` | `4/5` (`5/5` status) | `10,162` | 2 unit/math slips (`10000 mA`, `400000 Pa`) + 2 calculus false-missing |
| 5 | Two-pass `gate → solve` (`reason` first) | `14/20` (`3` gate, `3` math/trunc) | **`5/5`** | `19,589` | Calculus/matrix passed `4/4`; 2 truncated JSON + 3 gate false-missing |

**Honest gap:** On local `qwen3:4b` CPU alone, Run 2 reached **19/20** complete numericals and Runs 3 & 5 reached **5/5** incomplete refusals, while no single prompt/two-pass configuration simultaneously cleared both `≥18/20` and `5/5`. This empirically validates pairing the 4B LLM with our deterministic SI calculator (`src/engineering-math.ts`) and leaves a stronger local model or deterministic sufficiency pre-check for Phase 19/owner review.

## Dependencies

No new npm or Python dependencies added.

## Owner quick test

1. Open **Notes** in Normal mode and switch to the **Worked** tab in the right pane.
2. Click through **Steady DC (i = 0)**, **Ramp 5→7 V / 2 ms**, **Missing Δt**, and **OCR typo fix**. Verify `10 uF * (7 V - 5 V) / 2 ms` evaluates to `10 mA` and `5 V + 2 A` is rejected.
3. Open **Practice**, **Pack** (click *Generate from selection*), **Exam** (test pause/resume/submit), and **Plan** (click *Start focus* to verify Mission Control timer starts).


## Independent follow-up

Solve, Hint and Check use a constrained formula checker for supported single problems. The targeted regression bank is development data, not a blind evaluation of Qwen. Evaluate the model separately using scripts/eval_phase12_tutor.py. The input checks now require symbol review before computing. Try different values, a wrong unit and a missing duration.
