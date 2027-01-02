# JARVIS Features 101–200 — Final Handoff & Regression Report

- **Repository**: `https://github.com/abhirambuilds/JARVIS-Desktop-AI.git` (`main`)
- **Queue 1 Baseline (`001–100`)**: `60d20ce` ([UPGRADE-FINAL.md](UPGRADE-FINAL.md))
- **Queue 2 Feature Commits (`101–200`)**: `f82d096` (`101–110`), `95fe8ce` (`111–130`), `8cc0643` (`131–150`), `60f082c` (`151–170`), `2c938ec` (`171–200`), `f7d080a` (`JARVIS_STUDIOS_ONLY` smoke)
- **Source & License Matrix**: [FEATURE-SOURCES-101-200.md](FEATURE-SOURCES-101-200.md)
- **Local Progress Ledger** *(gitignored)*: `tmp/features-101-200/PROGRESS.md` (kept strictly separate from `tmp/upgrade100/PROGRESS.md`)

## 1. Executive Honesty Summary

All **10 lazy-loaded JARVIS Studios** (`Lectures`, `Research`, `Eng Lab`, `Logic`, `Tools`, `Spatial`, `Devices`, `Semester`, `Portfolio`, `Automation`) are implemented on JARVIS's existing stack (`react`, `three`, `lucide-react`, TypeScript, Python), wired into `StudiosHub.tsx`, `desk-commands.ts`, `reveal.tsx`, `voice.ts` (`onStudioInput` live voice routing), and `command-guide.tsx`, with **zero placeholder tabs**, **zero copied GPL/AGPL code**, and **zero startup/voice latency bloat** (every studio splits into a separate Vite chunk `2.5–18.0 kB`).

| Status | Count | Meaning |
| --- | ---: | --- |
| **`passed` (verified locally: engine + UI / test)** | **79** | Deterministic engine, unit test, and/or live UI tab verified with synthetic fixtures and zero external accounts |
| **`partial` (OS / live-network / hardware adapter pending)** | **21** | Core engine/contract/safety guards verified locally; live Win32 overlay, FS IPC, MediaRecorder, Crossref, LocalSend, KDE Connect, Home Assistant, RSS fetch, or local Git/AST IPC not yet wired (`112, 141, 144, 147, 148, 150, 153, 157, 161, 162, 164, 166, 167, 178, 179, 181, 182, 185, 192, 194, 199`) |
| **`blocked` / unimplemented** | **0** | No missing tabs or silent stubs |

> **Safety & honesty boundary:** All `161–170` smart-room/phone actions and `121–130` circuits/labs are explicitly marked **SIMULATED**. Zero real emails, WhatsApp messages, physical printer commands, smart-home writes, repository mutations, or live LAN device pairings occur.

## 2. Post-200 Verification Matrix (Both `001–100` and `101–200`)

| Check | Exact Result | Notes |
| --- | --- | --- |
| `npx.cmd tsc --noEmit` | **PASS (`0` errors)** | Clean ES2022 check |
| `npm.cmd test` | **PASS (`195/195`, `0` fail, `3.4 s`)** | Fixed IEEE 754 float drift in `classesNeededForTarget(7, 10, 80)` (`6 → 5`) |
| Python `unittest discover -s tests` | **PASS (`149/149`, `18.97 s`)** | `PHASE13_LEXICAL 15/15`, `PHASE13_HYBRID 15/15` |
| `pip check` | **PASS** | `No broken requirements found.` |
| `tests/ocr-scenes.ps1` | **PASS (`20/20` exact)** | Windows OCR fixture suite |
| `npm.cmd run build` | **PASS (`815 ms`)** | `StudiosHub 3.67 kB`, `SemesterStudio 4.57 kB`, `PortfolioStudio 3.56 kB`, `ProactiveStudio 2.83 kB`, `index 1,499.62 kB` (flat vs `60d20ce`) |
| `JARVIS_STUDIOS_ONLY=1` | **PASS (`tabs=10`, `errors=0`, `12 s`)** | Verified `1366×768` (`overflowX: false`, `tabsOverflow: false`), `1920×1080`, `Need 5 more attended class(es).`, `Esc`, and Command Guide |
| `--standby` | **PASS** | Cold standby, tray creation, reveal, and mute |
| `JARVIS_REVEAL_ONLY=1` | **PASS (`1,369/1,373 ≤ 33 ms · 99.7%`)** | Full opening, chapters, reduced motion |
| `JARVIS_VOICE_ONLY=1` | **PASS** | `Text 397 ms`, `Local clock 1157 ms`, `Calculator preview 659 ms`, `Search preview 983 ms`, `Date: Saturday, January 2, 2027`, `Local answer 1897 / 2593 ms` |
| `JARVIS_MISSION_ONLY=1` + `JARVIS_TEST_VISION=1` | **PASS (`13/13` camera tools)** | Radial menu, Air canvas/keyboard/calc/synth/mouse/slides/macros/windows/model/physics/media/desk |
| `JARVIS_WORKSPACE_ONLY=1` | **PASS** | Snap/lock, trainer, model sim cancel, crop OCR, local tutor |
| `JARVIS_REVIEW_ONLY=1` | **PASS** | Draft invalidation, spoken correction, one-shot mock handoff, duplicate rejection |
| `JARVIS_READER_ONLY=1` | **PASS** | Notes, Memory, Routines, Draft, Games + Chess move, Capsule |
| `JARVIS_ROUTING_ONLY=1` | **PASS (`721 ms` first text / `2328 ms` complete)** | Live local Ollama `qwen3:4b` |
| `JARVIS_STUDY_ONLY=1` + `JARVIS_TEST_VISION=1` | **PASS (`1m46s`)** | Live local `qwen3-vl:2b` diagram description (`"INPUT" -> "OUTPUT"`), floating note, follow-up, interruption |
| `--hands-free` | **OPEN — external minimize observed** | `tests/standby-smoke.cjs:17` saw `win.isVisible() === false` because `win.isMinimized()` became `true` externally at `t+2.03 s` (`FG_AOT_OFF` at `t+0.67 s`, `WIN_MIN` at `t+2.03 s`, zero `.minimize()` calls in JARVIS). **Needs owner foreground retest.** |
| `JARVIS_HALO_ONLY=1` | **OPEN — same external minimize** | `tests/halo-smoke.cjs:36` saw `win.isVisible() === false` after `opening-earth`. Same Windows minimize behavior observed during unattended run. **Needs owner foreground retest.** |

### Paired Local Voice Benchmark Comparison (`scripts/voice_benchmark.py`)

| Run | Trials | Pass | Wrong | `jarvis` ASR med / P95 | `friday` ASR med / P95 | `small.en` fallback | TTS hit / miss med |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `60d20ce` (after `001–100`) | 84 (`rep=3`) | 84/84 (100%) | 0 | — / `552.3 ms` | — / `505.8 ms` | 0 | `1.6 ms` / `839.8 ms` |
| **`2c938ec` (after `101–200`)** | 56 (`rep=2`, seed `20270102`) | **56/56 (100%)** | **0** | **`63.0 ms` / `365.7 ms`** | **`61.9 ms` / `362.8 ms`** | **0** (`parakeet:48, consensus:8`) | **`1.4 ms` / `911.7 ms`** |

*(Different repeat count `rep=2` vs `rep=3`; zero regression across decoders, accuracy, stop latency `57.2 ms / 52.2 ms`, or cache hit speed.)*

## 3. Visual Inspection Notes

- `tmp/studios-1366.png`: All 10 Studio tabs render cleanly in one horizontal row (`sw=1180, vw=1367, overflowX=false, tabsOverflow=false`). Minor polish note: the `Spoken Custom Dashboard Builder` text input is slightly narrow next to `Build` and `Swap 1↔2`, clipping `"current bui"`.
- `tmp/studios-1920.png`: Crisp spacing; `Semester` renders `Week B`, `70% · Need 5 more attended class(es).`, hypothetical grade `85.9%`, ambiguous `DD/MM` warning, and merged `150 min`.
- `tmp/opening-earth.png`: Zero clipping on `Skip opening ↗`, `Studios` header button aligned cleanly.
- `tmp/workspace-small.png` (`980×680`): Functional bounds clean, though the decorative horizontal hairline behind `.reveal-top` passes across the wrapped button row on narrow windows.

## 4. Windows Release Candidate Package

Built into a brand-new folder outside Git using `scripts/build_rc.ps1` (fixed a PowerShell `Get-Content` PSObject serialization bug that previously bloated `rc-manifest.json` to `3.9 MB` — now **812 bytes**!):
- **Folder**: `%LOCALAPPDATA%\Jarvis\rc\jarvis-rc-101-200-clean-20270102-211259`
- **Commit Packaged**: `f7d080a500d6f7d1e2a8f48f92215d38a3e0fc8f` (`Electron 45.8.2`, `AMD64`, `581.71 GB` free)
- **Verification**: `scripts/verify_rc.ps1` → `Verified 182 files for 0.1.0-rc2` (`EXIT=0`)
- **`SHA256SUMS.txt` SHA-256**: `cb3ccf3c327849476563d2303e5bb560cff6e73ea376b0a1a4fcb6be3660a10f`
- `signed: false` — local unsigned candidate; **do not publish before owner review & code signing**.

## 5. Complete Feature Matrix (`101–200`)

All entries share entry point: **Header `Studios` button** (or voice command listed below) → tab inside `StudiosHub` (`Esc` closes; `Close studios` closes by voice). Both JARVIS and FRIDAY accept every command.

| ID | Feature | Voice Command | UI Tab | Inputs / Proof | Test Mode | Deps / Consent | Honest Limits | Commit | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 101 | Lecture player w/ synced transcript | `Open lecture studio` | Lectures | Local video + SRT/VTT; 10m fixture ±1s | Unit + UI smoke | None / local file | Optional WhisperX auto-align worker pending | `f82d096` | passed |
| 102 | Search inside spoken lectures | `Where did the professor explain slip?` | Lectures | Cross-lecture hits, `-10s`, return playhead | Unit + UI smoke | None | — | `f82d096` | passed |
| 103 | Slide-change contact sheet | `Show every slide from this lecture` | Lectures | Webcam mask, jitter/fade filter, repeats | Unit | None | Frame-by-frame `<video>` canvas capture pending | `f82d096` | passed |
| 104 | Automatic lecture chapters | `Break this lecture into topics` | Lectures | Ordered non-overlapping, preserves edits | Unit | None | — | `f82d096` | passed |
| 105 | Doubt bookmarks during playback | `Mark this as a doubt and keep playing` | Lectures | Resolve/reopen, explicit cmd only | Unit | None | — | `f82d096` | passed |
| 106 | Tutor that pauses the lecture | `Pause and explain what he just derived` | Lectures | Bounded past-only cues, resume playhead | Unit | None | Uses bounded window only | `f82d096` | passed |
| 107 | Bilingual technical captions | `Show bilingual captions` | Lectures | 2nd SRT/VTT + glossary; missing-model safe | Unit | Optional Argos | No silent language substitution | `f82d096` | passed |
| 108 | Smart playback speed | `Smart speed` / `Normal speed` | Lectures | Preserves silent board derivations | Unit | None | — | `f82d096` | passed |
| 109 | Student and lecturer lanes | `Show only the questions from the audience` | Lectures | Anonymous lanes, overlap unassigned | Unit | None | Zero speaker identification | `f82d096` | passed |
| 110 | Printable lecture notebook | `Export lecture notebook` | Lectures | XSS-safe A4 HTML; private notes opt-in | Unit | None | — | `f82d096` | passed |
| 111 | Reference inbox | `Open research library` | Research | BibTeX/RIS/CSL parse & dedupe | Unit + UI smoke | None | — | `95fe8ce` | passed |
| 112 | Paper lookup from a DOI | `Find this DOI` | Research | Invalid DOI & offline cache guard | Unit | Opt-in Crossref | Live outbound lookup not enabled | `95fe8ce` | partial |
| 113 | Citation family tree | `Citation family tree` | Research | Cycle flag, cited vs citing, missing | Unit + UI smoke | None | — | `95fe8ce` | passed |
| 114 | Evidence cards for project claims | `Save evidence card` | Research | Source hash invalidation on edit | Unit | None | — | `95fe8ce` | passed |
| 115 | Research comparison matrix | `Compare datasets and metrics` | Research | Blocks ranking across incompatible units | Unit + UI smoke | None | — | `95fe8ce` | passed |
| 116 | Find disagreements in literature | `Check disagreements` | Research | Numeric conflicts vs incomparable pairs | Unit | None | — | `95fe8ce` | passed |
| 117 | Find unexplored combinations | `Find research gaps` | Research | Scoped matrix; adding paper closes gap | Unit | None | Never claims global novelty | `95fe8ce` | passed |
| 118 | Bibliography style switcher | `Switch to IEEE style` / `APA style` | Research | Reorder updates all reference numbers | Unit + UI smoke | None | — | `95fe8ce` | passed |
| 119 | Report citation inspector | `Inspect citations` | Research | Broken numeric vs unsourced `[CLAIM]` | Unit + UI smoke | None | — | `95fe8ce` | passed |
| 120 | Project defense evidence pack | `Export defense pack` | Research | XSS-safe HTML; omits PDFs & private paths | Unit + UI smoke | None | — | `95fe8ce` | passed |
| 121 | Build circuits by speaking | `Open engineering lab` / `Connect a 9 volt source...` | Eng Lab | Ideal DC graph parser | Unit + UI smoke | None | Ideal DC only; simulated | `95fe8ce` | passed |
| 122 | Virtual multimeter | `Measure voltage` | Eng Lab | MNA solver: 9V series -> `4.5V`, polarity | Unit + UI smoke | None | Simulated | `95fe8ce` | passed |
| 123 | Oscilloscope w/ cursors | `Oscilloscope` | Eng Lab | 50 Hz sine, period `20 ms`, silent | Unit | None | Simulated | `95fe8ce` | passed |
| 124 | RC charging experiment | `Double the capacitor` | Eng Lab | Original vs 2C (`tau=0.1s`, `63.2%`) | Unit + UI smoke | None | Simulated | `95fe8ce` | passed |
| 125 | Frequency-response bench | `Bode cutoff` | Eng Lab | `-3.01 dB` cutoff point | Unit + UI smoke | None | Simulated | `95fe8ce` | passed |
| 126 | Sampling & aliasing playground | `Check aliasing` | Eng Lab | `900 Hz @ 1 kHz -> 100 Hz` | Unit + UI smoke | None | Simulated | `95fe8ce` | passed |
| 127 | Control-system experiment | `Control step` | Eng Lab | 2nd-order damping regimes | Unit | None | Simulated | `95fe8ce` | passed |
| 128 | Mechanics & free-body diagrams | `Incline physics` | Eng Lab | `g*sin(theta)` + friction | Unit | None | Simulated | `95fe8ce` | passed |
| 129 | Measurement uncertainty notebook | `Uncertainty` | Eng Lab | Combined Type-A/B & unit check | Unit + UI smoke | None | — | `95fe8ce` | passed |
| 130 | Replayable lab experiments | `Export experiment` | Eng Lab | Versioned JSON marked `simulated: true` | Unit + UI smoke | None | — | `95fe8ce` | passed |
| 131 | Digital circuit from Boolean expr | `Open logic studio` | Logic | Restricted parser (zero eval), 8-row table | Unit + UI smoke | None | — | `8cc0643` | passed |
| 132 | Karnaugh map workshop | `Open k map` | Logic | Gray-code ordering & equivalence | Unit | None | — | `8cc0643` | passed |
| 133 | Digital timing analyzer | Logic tab | Logic | DFF synchronous/reset cycle trace | Unit + UI smoke | None | — | `8cc0643` | passed |
| 134 | Binary arithmetic microscope | Logic tab | Logic | `-5 = 11111011`, carry & overflow | Unit + UI smoke | None | — | `8cc0643` | passed |
| 135 | CPU pipeline viewer | `Open cpu pipeline` | Logic | LW→ADD hazard & forwarding toggle | Unit + UI smoke | None | — | `8cc0643` | passed |
| 136 | Cache locality experiment | Logic tab | Logic | Row vs column-major hit counts | Unit + UI smoke | None | — | `8cc0643` | passed |
| 137 | OS scheduling lab | Logic tab | Logic | Round-robin wait/turnaround | Unit + UI smoke | None | — | `8cc0643` | passed |
| 138 | Sorting race w/ op counts | Logic tab | Logic | Insertion vs Merge cmps/writes | Unit + UI smoke | None | — | `8cc0643` | passed |
| 139 | Pathfinding in drawn map | Logic tab | Logic | Weighted Dijkstra path & cost | Unit + UI smoke | None | — | `8cc0643` | passed |
| 140 | Data-structure debugger | Logic tab | Logic | BST insert/delete/inorder + undo | Unit + UI smoke | None | — | `8cc0643` | passed |
| 141 | Pin live window region | `Open windows tools` | Tools | Privacy blanking logic tested | Unit | Win32 overlay | Always-on-top live crop window IPC pending | `8cc0643` | partial |
| 142 | On-screen ruler & guides | Tools tab | Tools | DPI-scaled logical/physical gap | Unit + UI smoke | None | — | `8cc0643` | passed |
| 143 | Color & contrast sampler | `Open contrast sampler` | Tools | WCAG 2.1 ratio (`21:1`), AA/AAA | Unit + UI smoke | None | — | `8cc0643` | passed |
| 144 | Instant file peek | Tools tab | Tools | Engine guard only | Unit | Explorer IPC | Native file picker quick-peek IPC pending | `8cc0643` | partial |
| 145 | Explicit clipboard shelf | `Open clipboard shelf` | Tools | Opt-in pin, blocks secrets | Unit + UI smoke | None | Zero background polling | `8cc0643` | passed |
| 146 | Spoken templates w/ slots | Tools tab | Tools | Inert `{{slot}}` render, zero eval | Unit + UI smoke | None | — | `8cc0643` | passed |
| 147 | Batch rename w/ undo receipt | Tools tab | Tools | Dry-run plan + undo inverse | Unit | FS rename IPC | Live filesystem apply/undo IPC pending | `8cc0643` | partial |
| 148 | Duplicate file groups | Tools tab | Tools | Exact hash group logic | Unit | FS scan IPC | Live folder scan IPC pending | `8cc0643` | partial |
| 149 | Research tab collections | Tools tab | Tools | Strips token params & dedupes | Unit + UI smoke | None | — | `8cc0643` | passed |
| 150 | Two-folder version comparison | Tools tab | Tools | Modified/renamed/added diff | Unit | FS picker IPC | Live folder hash picker pending | `8cc0643` | partial |
| 151 | Turn air sketches into diagrams | `Open spatial studio` | Spatial | Flowchart recognition + undo | Unit | None | — | `60f082c` | passed |
| 152 | Architecture diagrams by voice | `Open architecture diagram` | Spatial | SVG + script-free static export | Unit + UI smoke | None | — | `60f082c` | passed |
| 153 | Spatial concept constellation | Spatial tab | Spatial | Layout math engine tested | Unit | Three.js UI | Interactive 3D canvas pending | `60f082c` | partial |
| 154 | Interactive particle sculpture | Spatial tab | Spatial | Bounded solver + freeze state | Unit | None | — | `60f082c` | passed |
| 155 | Vector-field explorer | `Open vector field` | Spatial | `grad(1,2)=(2,4)` live readouts | Unit + UI smoke | None | — | `60f082c` | passed |
| 156 | Exploded assembly demos | Spatial tab | Spatial | Zero-drift reassembly slider | Unit + UI smoke | None | — | `60f082c` | passed |
| 157 | Record narrated walkthrough | Spatial tab | Spatial | Event timeline replay engine | Unit | MediaRecorder | Live mic/screen recording pending | `60f082c` | partial |
| 158 | Replay demo at any step | Spatial tab | Spatial | Deterministic seek slider | Unit + UI smoke | None | — | `60f082c` | passed |
| 159 | Audience / presenter view | Spatial tab | Spatial | Excludes notes & private chat | Unit + UI smoke | None | — | `60f082c` | passed |
| 160 | Spatial storyboard tour | Spatial tab | Spatial | Ordering & skip logic | Unit | None | — | `60f082c` | passed |
| 161 | Nearby file handoff | `Open device hub` | Devices | Simulated LAN contract | Unit | LocalSend HW | Live TLS phone transfer pending owner device | `60f082c` | partial |
| 162 | Phone scan inbox | Devices tab | Devices | Simulated adapter | Unit | Paired phone | Live camera scan ingest pending | `60f082c` | partial |
| 163 | Continue reading across devices | Devices tab | Devices | Signed QR payload encoder | Unit + UI smoke | None | Simulated transport | `60f082c` | passed |
| 164 | Phone as presentation remote | Devices tab | Devices | Auth session gate tested | Unit | LAN remote | Live mobile controller pending | `60f082c` | partial |
| 165 | Cross-device copy pickup | Devices tab | Devices | Secret-blocking filter | Unit | None | Simulated transport | `60f082c` | passed |
| 166 | Find a paired phone | Devices tab | Devices | Simulated ring state | Unit | KDE Connect | Live phone ring pending | `60f082c` | partial |
| 167 | Read-only room dashboard | `Open room dashboard` | Devices | Simulated sensor contract | Unit | Home Assistant | Live HA token pairing pending | `60f082c` | partial |
| 168 | Study-light scenes | Devices tab | Devices | Lights-only guard blocks `lock.*` | Unit + UI smoke | None | Simulated | `60f082c` | passed |
| 169 | Electricity-use explorer | Devices tab | Devices | `100W * 2h = 0.2 kWh` | Unit + UI smoke | None | — | `60f082c` | passed |
| 170 | Room-aware study suggestions | Devices tab | Devices | Hysteresis anti-flap logic | Unit | None | Simulated sensors | `60f082c` | passed |
| 171 | Alternating-week timetable | `Open semester planner` | Semester | A/B rotation + ICS dedupe | Unit + UI smoke | None | — | `2c938ec` | passed |
| 172 | Attendance planner | `Open attendance simulator` | Semester | Exact integer pct math (`7/10@80%→5`) | Unit + UI smoke | None | Fixed IEEE 754 float bug | `2c938ec` | passed |
| 173 | Grade scenario simulator | `Open grade simulator` | Semester | Hypothetical vs actual, drop-lowest | Unit + UI smoke | None | — | `2c938ec` | passed |
| 174 | Syllabus-to-deadline inbox | Semester tab | Semester | Ambiguous `DD/MM` flag | Unit + UI smoke | None | — | `2c938ec` | passed |
| 175 | Campus route & departure planner | Semester tab | Semester | Closed-path & wheelchair Dijkstra | Unit | None | — | `2c938ec` | passed |
| 176 | Group project dependency board | Semester tab | Semester | Cycle detection + blocked list | Unit + UI smoke | None | — | `2c938ec` | passed |
| 177 | Common meeting slot finder | Semester tab | Semester | Privacy-safe busy-only UTC intersection | Unit + UI smoke | None | — | `2c938ec` | passed |
| 178 | Meeting decision register | Semester tab | Semester | Dependency board model | Unit | None | Transcript extractor pending | `2c938ec` | partial |
| 179 | Personal focus timeline | Semester tab | Semester | Interval math ready | Unit | Opt-in Win32 | Local foreground logger pending | `2c938ec` | partial |
| 180 | Weekly planning vs reality | Semester tab | Semester | Merged non-overlapping sum (`150 min`) | Unit + UI smoke | None | — | `2c938ec` | passed |
| 181 | Walk through repository | `Open portfolio studio` | Portfolio | UI scaffold ready | Unit | Local FS/AST | Read-only repo tree IPC pending | `2c938ec` | partial |
| 182 | Project evolution timeline | Portfolio tab | Portfolio | UI scaffold ready | Unit | Local Git | Read-only `git log` IPC pending | `2c938ec` | partial |
| 183 | Evidence-backed résumé bullets | `Open resume coach` | Portfolio | Rejects missing/stale proof IDs | Unit + UI smoke | None | — | `2c938ec` | passed |
| 184 | Job description skill map | Portfolio tab | Portfolio | Matched vs unproven gap skills | Unit + UI smoke | None | — | `2c938ec` | passed |
| 185 | Adaptive mock tech interview | Portfolio tab | Portfolio | Rehearsal coach scaffold | Unit | Local LLM | Live multi-turn Q&A hook pending | `2c938ec` | partial |
| 186 | Speaking coach w/ timeline | Portfolio tab | Portfolio | Fillers + WPM (`105 WPM`) | Unit + UI smoke | None | — | `2c938ec` | passed |
| 187 | Voice-following teleprompter | Portfolio tab | Portfolio | Token-overlap cursor alignment | Unit | None | — | `2c938ec` | passed |
| 188 | Timed project pitch rehearsal | `Open pitch timer` | Portfolio | Segment overrun detector | Unit + UI smoke | None | — | `2c938ec` | passed |
| 189 | Git collaboration simulator | Portfolio tab | Portfolio | Pure 3-way merge, conflict markers | Unit + UI smoke | None | Zero repo mutations | `2c938ec` | passed |
| 190 | One-click portfolio demo director | Portfolio tab | Portfolio | Excludes `usesPrivateData` shots | Unit | None | — | `2c938ec` | passed |
| 191 | Personal dictionary | `Open automation studio` | Automation | Dictation-only `vlsi → VLSI` | Unit + UI smoke | None | Never grants approvals | `2c938ec` | passed |
| 192 | Personal news & research radio | Automation tab | Automation | XSS-safe RSS/Atom parser | Unit | Opt-in net | Live feed polling pending | `2c938ec` | partial |
| 193 | Campus notice change detector | Automation tab | Automation | Ignores cosmetic view counts | Unit + UI smoke | None | — | `2c938ec` | passed |
| 194 | Download completion assistant | Automation tab | Automation | Stable-size + `.crdownload` guard | Unit | FS watcher | Live Downloads watcher pending | `2c938ec` | partial |
| 195 | Local build & experiment monitor | Automation tab | Automation | `100%` w/o exit `0` → `unknown` | Unit + UI smoke | None | — | `2c938ec` | passed |
| 196 | Visual rules editor | Automation tab | Automation | Budget + local-notice-only guard | Unit | None | — | `2c938ec` | passed |
| 197 | Notification inbox w/ quiet window | `Open notification inbox` | Automation | Urgent approvals bypass quiet window | Unit | None | — | `2c938ec` | passed |
| 198 | Save & restore working context | Automation tab | Automation | Strips tokens/secrets/approval keys | Unit | None | — | `2c938ec` | passed |
| 199 | Explain why JARVIS acted | `What happened?` | Normal / Voice | Existing `TurnTracer` + step history | Voice + Unit | None | Dedicated timeline UI pending | `6e05a3d` / `2c938ec` | partial |
| 200 | Custom dashboard by speaking | `Make me a dashboard with my next lab...` | Automation | Live `onStudioInput` voice hook + allowlist | Unit + UI smoke | None | Zero eval / zero untrusted widgets | `2c938ec` | passed |

## 6. 5-Minute Owner Demo

1. Launch **Start JARVIS.cmd** (foreground) and confirm the Earth/Moon opening plays and `Skip opening` works cleanly; retest `--hands-free` and `Halo Mode` in the foreground (without background minimization).
2. Click **Studios** (or say *"Jarvis, open studios"*): switch across all 10 tabs.
3. **Lectures**: Say *"Where did the professor explain slip?"* or click **Mark doubt** → **Pause & explain** → **Export A4 HTML**.
4. **Eng Lab**: Say *"Double the capacitor"* and confirm the RC time constant doubles (labeled **SIMULATED**).
5. **Semester**: Enter `Att=7, Tot=10, Target%=80` → verify **`Need 5 more attended class(es).`** and ambiguous `03/04/2027` warning.
6. **Automation**: Say *"Make me a dashboard with my next lab and exam countdown"* and click **Swap 1↔2**; confirm `Build at 100% with no exit code → status=unknown`.
7. **Devices**: Confirm **`SIMULATED LOCAL ADAPTERS`**, `lock.front` blocked by light-only scene guard, and `100 W × 2 h = 0.2 kWh`.
8. Run the real-hardware checklist ([OWNER-REVIEW.md](OWNER-REVIEW.md)) for microphone acoustics, Indian English wake reliability, webcam reach calibration, and Windows sign-in listener.

## 7. Known Issues & Next Recommended Steps

1. **`HANDS_FREE` & `HALO` unattended minimize**: Trace showed `FG_AOT_OFF` at `t+0.67 s`, external `WIN_MIN` at `t+2.03 s` (zero `.minimize()` calls anywhere in JARVIS). Retest in an interactive foreground session before release sign-off.
2. **Minor visual polish**: Widen the dashboard text input inside `ProactiveStudio.tsx`; scope the `.reveal-top` hairline for wrapped buttons at `980×680`.
3. **Optional live adapters (`21 partial` rows)**: Wire read-only local IPC adapters in future focused PRs for file peek/duplicate scan/folder diff (`144, 148, 150`), repo AST & `git log` (`181, 182`), MediaRecorder walkthrough (`157`), Win32 region pin (`141`), and opt-in paired devices (`161–167`).
4. **RC signing & clean-VM test**: The new RC folder is unsigned (`signed: false`); test on a clean Windows account and code-sign before any public binary release.
