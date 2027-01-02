# Open-Source Upgrade Sources, Architecture Comparison & Ticket Matrix

This matrix records the repositories, streaming voice architectures, desktop/study libraries, and public demonstrations evaluated for the 100-prompt upgrade starting from commit `594c050`. Code licenses, model/weight licenses, and transitive runtime dependencies are tracked separately. No upstream runtime or model weight is bundled directly into Git.

> [!NOTE]
> Evidence labels strictly distinguish **source inspected / public metadata verified** from **unavailable or unverified**. Public YouTube entries below are **description/listing-only** — video footage was not watched or claimed to measure real-world latency.

## 1. Assistant & Local Agent Repositories (Prompt 005)

| Project | URL | Verified License (Code / Weights / Deps) | Key Capability / Workflow | Windows & Local Fit | Adoption Decision & Target Prompt |
| --- | --- | --- | --- | --- | --- |
| `open-jarvis/OpenJarvis` | https://github.com/open-jarvis/OpenJarvis | Permissive OSS (Apache-2.0 class; verify root `LICENSE` before any code reuse) | On-device agent telemetry, evaluation & routing discipline | High (local-first) | Design reference only — extend monotonic `turnId` tracing (`003`, `087`) & evaluation harness (`004`) |
| `Sukeesh/Jarvis` | https://github.com/sukeesh/Jarvis (ref `0c62c730`) | **MIT** (`public/Sukeesh-Jarvis-LICENSE.txt`) | Unit conversion plugin patterns (`length_conv.py`, `speed_conv.py`) | High (pure formulas) | Already adapted into `src/conversions.ts`; audit remaining unit/date utilities (`026`) |
| `microsoft/JARVIS` | https://github.com/microsoft/JARVIS | **MIT** | Staged task planning (`plan → execute → summarize`) | Medium (cloud LLM upstream) | Pattern only — bounded multi-step checkpoints & recovery (`049`) |
| `Gladiator07/JARVIS` | https://github.com/Gladiator07/JARVIS | **MIT** | Spoken system vitals & status phrasing | High (Windows `psutil`) | Pattern already used in `/voice/vitals`; expand everyday briefing (`082`) |
| `kishanrajput23/Jarvis-Desktop-Voice-Assistant` | https://github.com/kishanrajput23/Jarvis-Desktop-Voice-Assistant | **MIT** | Desktop automation shortcuts, basic reminders, media controls | High (Windows Python) | Pattern reference — unify command registry (`031`), media/nav actions (`035`, `037`) |
| `EricTechPro/jarvis` | https://github.com/EricTechPro/jarvis | **AGPL-3.0** (strong copyleft) | Read-only screen element pointing / overlay | High (concept only) | Concept only — do **not** copy AGPL code; refine own OCR highlight (`065–068`) |
| `codeWithNitish01/OpenUltron` | https://github.com/codeWithNitish01/OpenUltron | **Apache-2.0** | Ultron-inspired desktop voice workflow & Ollama integration | High (local Ollama) | Design review only — check wake/interrupt UX (`012`, `021`) |
| `IamWedie/ultron` | https://github.com/IamWedie/ultron | **Unverified / repo missing or renamed** | Historical Gemini live two-way audio reference | Low (cloud-dependent) | Excluded from code reuse; retain local barge-in microphone pattern (`021`) |
| `Nethran76/Jarvis` | https://github.com/Nethran76/Jarvis | **Unverified / no indexed public license** | Everyday utility commands & dictation separation | Reference only | Excluded from code reuse; no code copied |
| `stevensaint/jarvis` | https://github.com/stevensaint/jarvis | **Unverified / no indexed public license** | Local wake & draft separation | Reference only | Excluded from code reuse; no code copied |
| `Ammaribrahimbinumar/AI-JARVIS-ASSISTANT-OFFLINE-MODE` | https://github.com/Ammaribrahimbinumar/AI-JARVIS-ASSISTANT-OFFLINE-MODE | **No explicit license file** | Offline voice-assistant workflow | Reference only | Excluded — no license grants reuse rights |

## 2. Streaming Voice Architectures & Latency Budget (Prompt 006)

| Project | URL | License (Code / Deps) | Architectural Insight | Local Pipeline Cost vs JARVIS (`594c050`) | Rollback Condition |
| --- | --- | --- | --- | --- | --- |
| `KoljaB/RealtimeSTT` | https://github.com/KoljaB/RealtimeSTT | **Apache-2.0** (engines/models carry separate terms) | Dual-stage VAD + early/speculative transcript during quiet tail | Already mirrored in `VoiceGate.speculate()` + `early_command()`; extend consensus/no-duplicate decode (`016`, `017`) | Roll back if false triggers > 0 on negative corpus (`013`) |
| `KoljaB/RealtimeTTS` | https://github.com/KoljaB/RealtimeTTS | **Apache-2.0** (`>=0.8.11`; `<=0.8.10` MIT; voices separate) | Release first stable phrase quickly; synthesize chunk `n+1` while playing `n` | Baseline `VoicePlayout` already queues on one `AudioContext` clock; uncached TTS is `715–1097 ms` (`022`, `023`) | Roll back if audio underrun/gap or clipping appears |
| `KoljaB/RealtimeVoiceChat` | https://github.com/KoljaB/RealtimeVoiceChat | **Apache-2.0** (third-party models separate) | Shared turn-taking pipeline decoupling ASR, LLM stream, TTS queue, and barge-in abort | Our `VoiceController` currently lacks unified `turnId` & cross-phase stop trace (`003`, `021`, `028`) | Roll back if stop latency worsens or stale audio plays |
| `KoljaB/stream2sentence` | https://github.com/KoljaB/stream2sentence | **Apache-2.0** (`>=1.1.3`; `<=1.1.2` MIT) | Clause/punctuation boundary detection with min-first-chunk length & decimal safety | Compare against `src/speech-chunks.ts`; handle engineering symbols/decimals (`3.14`, `0.5 A`, `C++`) (`022`, `028`) | Roll back if fragmented phrasing or split decimals occur |
| `pipecat-ai/pipecat` | https://github.com/pipecat-ai/pipecat | **BSD-2-Clause** | Frame-level separation of VAD, end-of-turn, interruption, and downstream cancellation | Reference for explicit cancellation tokens across recognition/LLM/TTS (`021`, `028`) | No new server framework added |
| `livekit/agents` | https://github.com/livekit/agents | **Apache-2.0** (turn-detection model weights carry separate LiveKit Model License) | End-of-turn vs silence timeout distinction (`short tail` for commands, `hesitation tolerance` for queries) | Adaptive tail framing in `VoiceGate` (`014`) without cloud WebRTC dependency | Roll back if command latency rises > 150 ms or cuts hesitant speech |
| `thewh1teagle/kokoro-onnx` | https://github.com/thewh1teagle/kokoro-onnx | **MIT** (wrapper), **Apache-2.0** (Kokoro model/voices), **GPL-3.0** (`espeak-ng`/`phonemizer` deps) | Already installed locally (`kokoro-v1.0.int8.onnx`); CPU session tuning + cue caching | Cached cues `1.0–3.5 ms`; uncached 8–13 words `715–1097 ms` — test thread/chunking/warmup (`010`, `023`, `025`) | Keep GPL-3.0 dependency documented in `THIRD-PARTY-NOTICES.md` |

### Target Latency Budget (Warm Local Laptop, End-of-Voiced-Sample to Event)

| Budget Stage | Baseline (`594c050`) | Target Budget | Assigned Optimization Prompts |
| --- | --- | --- | --- |
| Endpoint tail (silence detection) | `260 ms` (`13 × 20 ms`) | `180–260 ms` adaptive (provisional at `120 ms`) | `014`, `017` |
| Shared VAD + denoise + normalize | Unmeasured separately | `<= 35 ms` | `003`, `010`, `017` |
| ASR decode (Parakeet CTC / `tiny.en` / `small.en`) | `62.5 ms` synthetic median (excl. `small.en` fallback) | `<= 120 ms` P50 / `<= 250 ms` P95 (commands) | `015`, `016`, `017` |
| Intent + dispatch (deterministic) | Unmeasured separately | `<= 15 ms` | `003`, `031`, `032` |
| Local Qwen first useful token (`qwen3:4b`) | `2.46–2.99 s` (historical dev runs) | `<= 1.5–2.0 s` P50 | `010`, `027` |
| TTS first chunk (cached / uncached 6–8 words) | `1.0–3.5 ms` cached / `714.5 ms` uncached | `<= 10 ms` cached / `<= 450 ms` uncached | `010`, `023`, `025` |
| Playout decode + Web Audio schedule | Unmeasured separately | `<= 40 ms` | `003`, `022` |
| Interruption end-of-stop to silence | Unmeasured separately | `<= 350 ms` P50 / `<= 700 ms` P95 | `021`, `028`, `030` |

*Cloud-session architectures (OpenAI Realtime, Gemini Live, LiveKit Cloud) are excluded from the default offline path because they require paid keys, continuous upstream audio, and conflict with our local-first privacy requirement.*

## 3. Desktop, Study, Gesture & 3D Libraries (Prompt 007)

| Area | Candidates Compared (Licenses) | Concrete Feature / Utterance | Privacy & Dependency Cost | Target Module & Prompt |
| --- | --- | --- | --- | --- |
| Screen OCR | `microsoft/PowerToys` (**MIT**, Windows OCR); `RapidAI/RapidOCR` (**Apache-2.0** code/default models; optional lite model has separate OpenRAIL-M); `tesseract-ocr/tesseract` (**Apache-2.0**) | “Read this formula on my screen” — preserve Windows OCR (zero extra bundle, 20/20 synthetic scenes), add scale/DPI & uncertainty checks | Zero new binary; offline local pixels only | `src/study-target.ts`, `src/study-checks.ts`, `scripts/read_crop.ps1` (`065–067`) |
| Document reading | `mozilla/pdf.js` (**Apache-2.0**, installed `6.5.438`); `pypdf` (**BSD-3-Clause**, installed `7.4.2`) | “Explain the selected line on page 3” — reading-order sorting, rotation/zoom sync, exact duplicate-line anchoring | Already installed; zero new dep | `src/pdf-viewer.tsx`, `src/study-reader.tsx`, `backend/pptx_reader.py` (`071–073`) |
| Spaced repetition & study | `ankitects/anki` (**AGPL-3.0** — concept only, **do not copy code**); SM-2 algorithm (publicly documented scheduling math) | “Quiz me on overdue flashcards” / “Plan my revision for Friday” | Zero AGPL dep; clean original local scheduler | `src/practice-bank.ts`, `src/tutor-panel.tsx` (`076`, `077`, `079`) |
| Hand gestures | `google-ai-edge/mediapipe` (**Apache-2.0** code; model card terms separate — already bundled); `collidingScopes/threejs-handtracking-101` (design ref); `andypotato/fingerpose` (finger-curl design ref) | “Calibrate reach”, “Air mouse”, “Air keyboard”, two-hand grab/rotate with tracking-loss rollback | Already installed; webcam stays local | `src/hand-control.ts`, `src/gesture-engine.ts`, `src/workspace.ts`, `src/phase08/` (`055–060`) |
| 3D inspection | `mrdoob/three.js` (**MIT**, installed); STL/OBJ + optional glTF/GLB (`GLTFLoader` bundled in `three/examples/jsm`) | “Preview print”, “Rotate 45 degrees”, “Show wireframe”, “Switch to inches” | Zero new package (`three` already installed) | `src/phase09/ModelDesk.tsx`, `src/phase09/` (`061–064`) |
| Offline games & utilities | Existing `chess` / `connect4` / `tictactoe` engines + `Sukeesh/Jarvis` (**MIT**) conversions | “Knight from G1 to F3”, “Undo move”, “Set timer for 20 minutes”, “Convert 5 miles to km” | Zero network; deterministic local worker | `src/games/`, `src/game-room.tsx`, `src/personal-tools.ts`, `src/conversions.ts` (`081–083`) |

## 4. Public Demonstration Cross-Check (Prompt 008)

| # | Public URL / Listing | Evidence Type | Observable / Documented Interaction | Constraint / Caveat | Linked Prompts |
| --- | --- | --- | --- | --- | --- |
| 1 | https://www.youtube.com/watch?v=Fhm8goKN6rM | Listing/description only (not watched) | LiveKit tutorial: real-time voice agent with wake/turn handling and desktop commands | Cloud/WebRTC stack differs from local Electron+FastAPI | `006`, `014`, `021` |
| 2 | https://www.youtube.com/watch?v=Tp5KDFkxK20 | Listing/description only (not watched) | Ultron desktop demo: voice-driven assistant UI + reactive visual feedback | Cannot infer real latency from edited demo | `006`, `053`, `054` |
| 3 | YouTube search: *“Stanford Just Made a NEW Free JARVIS (OpenJarvis Full Setup)”* | Search summary only (not watched) | Local OpenJarvis installation, daily briefing & voice workflow | Verify all behaviors directly in `open-jarvis/OpenJarvis` source | `005`, `082`, `087` |
| 4 | YouTube search: *“Voice to Claude Code: SPEAK to SHIP Agentic Coding AI Assistant”* | Search summary only (not watched) | `RealtimeSTT` feeding hands-free voice dictation into developer agent | Dictation vs command separation required so content never executes | `014`, `036`, `046` |
| 5 | YouTube search: *“Build JARVIS 4.0 AI Assistant”* | Search summary only (not watched) | Combined wake word, browser/app control, and webcam vision workflow | Requires explicit per-action approval and camera-off default | `041`, `053`, `065` |

## 5. Distinct Discovered Features → Prompt Matrix (Prompt 009)

| ID | Feature / User Benefit | Source Reference | Adoption Method | Verification Test | Assigned Prompt | Status |
| --- | --- | --- | --- | --- | --- | --- |
| S-01 | Unified anonymous monotonic `turnId` latency tracing | `open-jarvis/OpenJarvis`, `RealtimeVoiceChat` | Original TypeScript/Python trace headers & ring buffer | Unit test: cancel/skew/concurrent/no-PII | `003` | pending |
| S-02 | Randomized speaker × agent × order paired benchmark | `OpenJarvis` eval ethos | Extend `scripts/voice_benchmark.py` + `tests/voice-smoke.cjs` | Rejects empty set; outputs P50/P95/errors | `004` | pending |
| S-03 | Adaptive silence tail (short commands vs hesitant queries) | `livekit/agents`, `pipecat-ai/pipecat` | Tune `VoiceGate` tail + `speculate()` | Synthetic hesitant & fast speech corpus | `014` | pending |
| S-04 | Dual-decoder consensus without redundant 3rd decode | `KoljaB/RealtimeSTT` | Parallel/fast-path reconciliation + C++/C#/digit safety | Long wake-and-search paired suite | `016`, `017` | pending |
| S-05 | Cross-phase immediate barge-in cancellation token | `pipecat-ai/pipecat`, `RealtimeVoiceChat` | Unified abort across ASR, LLM stream, TTS, playout | Stop-during-every-phase test (≤350 ms P50) | `021`, `028` | pending |
| S-06 | Decimal/symbol-safe sentence chunker for gapless TTS | `KoljaB/stream2sentence`, `KoljaB/RealtimeTTS` | Upgrade `src/speech-chunks.ts` + pre-fetch next chunk | Long engineering explanation continuity test | `022` | pending |
| S-07 | Kokoro thread/cache/first-phrase latency optimization | `thewh1teagle/kokoro-onnx` | Benchmark threads, warmup, versioned safe cue cache | `scripts/voice_benchmark.py` before/after | `010`, `023`, `025` | pending |
| S-08 | Single reconciled command registry & coverage audit | `kishanrajput23/Jarvis-Desktop-Voice-Assistant` | Reconcile `desktop_actions.py`, `desk-commands.ts`, guide | Every documented phrase matches parser | `031`, `084` | pending |
| S-09 | Dictation-vs-command isolation for editors & delegation | `RealtimeSTT` demos, `stevensaint` concept | Bound editor target + literal payload mode | Dictating “close calculator” never closes it | `036`, `046` | pending |
| S-10 | Staged multi-step checkpoints with pause/resume/rollback | `microsoft/JARVIS` | Extend `src/orchestrator.ts` & `backend/delegation.py` | Duplicate/failure/restart recovery tests | `048`, `049` | pending |
| S-11 | Clean SM-2-style spaced repetition & revision timetable | `ankitects/anki` (concept only — no AGPL code) | Original scheduler in `src/practice-bank.ts` / `tutor-panel.tsx` | Fake-clock overdue/ease/export tests | `076`, `077`, `079` | pending |
| S-12 | Expanded `three/examples/jsm` glTF/GLB inspection & measurement | `mrdoob/three.js` | Optional local loader with byte/triangle limits + disposal | Corrupt/oversized/multi-format fixture tests | `061–064` | pending |
| S-13 | Auditable citation jump + moved-file recovery | `mozilla/pdf.js`, `pypdf` | Extend `backend/local_index.py` & `doc_store.py` | Rename/move/edit/conflict fixture suite | `078` | pending |
| S-14 | Everyday briefing & richer offline unit/date tools | `Gladiator07/JARVIS`, `Sukeesh/Jarvis` | Extend `src/personal-tools.ts`, `src/conversions.ts` | Fake-clock DST/leap-year/timezone tests | `026`, `081`, `082` | pending |
| S-15 | Remaining compatible polish items & deferred source gaps | Full matrix sweep | Catch-all verified implementation + license check | Independent end-to-end verification | `089` | pending |

### Explicit Exclusions

- **Paid cloud voice/realtime APIs** (OpenAI Realtime, LiveKit Cloud, Gemini Live default): excluded to preserve zero-cost offline operation and privacy.
- **AGPL-3.0 code (`ankitects/anki`, `EricTechPro/jarvis`)**: concepts only; zero source copied.
- **Unlicensed / missing repositories (`Ammaribrahimbinumar/...`, `IamWedie/ultron`, `Nethran76/Jarvis`, `stevensaint/jarvis`)**: zero code copied.
- **Physical 3D printer / auto-send email / silent live AI scraping**: excluded for safety; draft handoffs and virtual print previews remain mandatory.
- **Additional OCR engine downloads (`PaddleOCR`, `Tesseract`)**: excluded from default bundle since Windows OCR already scores `20/20` on synthetic scenes with zero extra disk footprint; revisit only if unseen scaled scenes in Prompt `067` expose a concrete Windows OCR failure.
