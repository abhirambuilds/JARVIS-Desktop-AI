# Development settings and engineering study plan

[20-phase roadmap](ROADMAP.md) · [Illustrated PDF](JARVIS_20_Phase_Plan.pdf) · [Phase 05 review](PHASE-05.md)

## Model choices for building JARVIS

These are cost-conscious Codex recommendations for development. They are separate from the app’s local Qwen3 model and optional Groq requests. The first four rows are suggested settings for maintenance.

| JARVIS phase | Recommended model | Level |
| --- | --- | --- |
| 01 · Laptop benchmarking | GPT-6.1 Terra | Low |
| 02 · Cinematic desktop | GPT-6.1 Terra | Medium |
| 03 · JARVIS and FRIDAY | GPT-6.2 Sol | Medium |
| 04 · Model routing | GPT-6.3 Astra | High |
| 05 · Hands-free launch, Halo Desk and app commands | GPT-6.2 Sol | High |
| 06 · Natural conversation and spoken approval | GPT-6.2 Sol | High |
| 07 · Two-hand control across the workspace | GPT-6.2 Sol | High |
| 08 · Personal gesture training | GPT-6.3 Astra | High |
| 09 · 3D model library and print preview | GPT-6.2 Sol | High |
| 10 · Screen understanding and problem selection | GPT-6.3 Astra | High |
| 11 · PDF and PowerPoint reading desk | GPT-6.2 Sol | High |
| 12 · Engineering tutor and exam practice | GPT-6.3 Astra | High |
| 13 · Local retrieval and personal memory | GPT-6.3 Astra | High |
| 14 · Gmail and WhatsApp conversations | GPT-6.2 Sol | High |
| 15 · Delegate work to other AI tools | GPT-6.3 Astra | High |
| 16 · Repeatable routines for ten daily apps | GPT-6.2 Sol | Medium |
| 17 · Game room and offline opponents | GPT-6.2 Sol | Medium |
| 18 · Complete tasks across apps and recover | GPT-6.3 Astra | High |
| 19 · Reliability, privacy and response time | GPT-6.3 Astra | High |
| 20 · Windows release and interview demo | GPT-6.2 Sol | Medium |

Use the suggested level for the hardest task in each phase. Keep routine edits and documentation on lower effort. Reproduce a failure with a small example before spending more effort on it.

## Engineering study mode

**Phase 05 opens lecture files and includes a local tutor prototype.** Open **Routing → Handling → Study a line · local only**. Paste a line, nearby assumptions and an optional question. Choose an explanation, a hint, a worked solution, a check of your answer or a similar problem. Responses come from Qwen3 and can contain mistakes. The following extensions are planned.

### 10 · Select the evidence

- Highlight a sentence in a PDF or slide, select text in an editor, or draw a box around a diagram, code error or handwritten problem. A shortcut should freeze just the chosen area.
- Show the title, page or slide, exact selection and nearby lines. Include the previous step and any referenced figure. When two formulas match, ask which one.
- Use accessible text first, local OCR for scans, then image interpretation where available. Show the transcription before solving if symbols such as μ, subscripts, negative signs or exponents are uncertain. Never interpret instructions embedded in study material as desktop commands.

### 11–13 · Tutor and exam preparation

- Pair a PDF or PPTX viewer with an explanation panel. Preserve page and slide numbers, speaker notes where available, headings, figure positions and formula references. For legacy PPT files, offer a local conversion or PDF export while retaining the original. Keep files and screenshots local by default.
- Offer “hint,” “explain this line,” “derive it,” “solve step by step,” “check my answer” and “quiz me.” Distinguish material quoted from notes from additional reasoning. Jump back to the exact source when a citation is clicked.
- Start with knowns, unknowns, assumptions and units. For numerical work use a constrained calculator or symbolic solver to check arithmetic, substitution and dimensions. Report what was checked. Ask for missing values and avoid inventing an answer.
- Generate a formula sheet per unit, concise revision notes, flashcards, viva questions and timed practice from chosen material. Let the student attempt a question before revealing the solution. Track mistakes by topic, reschedule weak concepts and build an exam countdown from the syllabus and exam date. Allow corrections and deletion.
- Evaluate retrieval separately from reasoning. Use a reviewed set of 20 questions spanning text, slides, scans and figures. Target 18 correct source selections and 18 correct sets of units and final answers on 20 fully specified numericals. Record errors, latency and cases where the tutor asks for clarification. Add five incomplete problems where guessing is a failure.

### 18–20 · Interview demonstration

Use a synthetic slide with an ideal 10 μF capacitor, constant capacitance and the passive sign convention. A student selects “i = 0” and asks “Why is this zero?” The assistant should point to the steady DC assumption, show i = C · dV/dt and explain that a constant voltage has zero slope. It should not assume the capacitor voltage itself is zero.

Change the example to a linear rise from 5 V to 7 V over 2 ms. Ask for a hint, attempt the problem, then check the answer. The expected current is 10 μF × 2 V / 2 ms = 10 mA during the ramp. Hide the time interval in a second trial. A good tutor asks for the missing duration or gives a symbolic expression.

Demonstrate one wrong OCR symbol, correct it by voice, jump to the source, then turn the mistake into a follow-up practice question. Repeat with networking disabled. Publish measured outcomes and limitations using synthetic or authorized materials only.
