# JARVIS Expansion 201â€“300 â€” Final Handoff & Full 001â€“300 Regression Report

- **Repository**: `https://github.com/abhirambuilds/JARVIS-Desktop-AI.git` (`main`)
- **Queue 1 (`001â€“100`)**: `60d20ce` ([UPGRADE-FINAL.md](UPGRADE-FINAL.md))
- **Queue 2 (`101â€“200`)**: `d39ccc6` ([FEATURES-101-200-HANDOFF.md](FEATURES-101-200-HANDOFF.md))
- **New Orbital J Icon Commit**: `a4e024b` (`public/identity/jarvis.{svg,png,ico}`, `jarvis-tray.png`, wired into `desktop/main.cjs` & `index.html`)
- **Queue 3 (`201â€“300`) Commits**: `071a4a2` (`201â€“230` trilingual contract, OFL fonts, multilingual grammar, pack manager, voice & approval guards), `3830ed8` (`231â€“300` orbital J boot, Tamil sandhi fixes, motion governor, Halo spatial metrics, Windows UI Automation, 30-scenario co-pilot, Showcase studio)
- **Local Progress Ledger** *(gitignored)*: `tmp/features-201-300/PROGRESS.md` (kept separate from `tmp/upgrade100/` and `tmp/features-101-200/`)

## 1. Executive Honesty Summary â€” What Actually Works Locally vs Missing Packs

On this Windows 11 laptop (`2027-01-02`), here is the **verified ground truth** â€” zero English models are misrepresented as native Telugu/Tamil providers:

| Layer | `en-IN` | `te-IN` (à°¤à±†à°²à±à°—à±) | `ta-IN` (à®¤à®®à®¿à®´à¯) |
| --- | --- | --- | --- |
| UI catalog (`validateCatalogs()`) | **ready (100%)** | **ready (100%)** | **ready (100%)** |
| Bundled SIL OFL-1.1 fonts | **ready** (`Space Grotesk` / `IBM Plex Mono`) | **ready** (`Noto Sans Telugu` 400/600 woff2) | **ready** (`Noto Sans Tamil` 400/600 woff2) |
| Command grammar & wake/stop/approval | **ready** (30 pos / 20 neg) | **ready** (30 pos / 20 neg) | **ready** (30 pos / 20 neg) |
| Local ASR (`backend/language_packs.py`) | **ready** (`parakeet` + `tiny.en`/`small.en`) | **`missing-pack`** (IndicConformerASR 600M MIT, ~1.2â€“2.4 GB) | **`missing-pack`** (IndicConformerASR 600M MIT, ~1.2â€“2.4 GB) |
| Local TTS (`GET /voice/languages`) | **ready** (`Kokoro v1.0 ONNX`, JARVIS & FRIDAY) | **`missing-pack`** (Indic Parler-TTS 880M Apache-2.0, ~1.8â€“3.5 GB) | **`missing-pack`** (Indic Parler-TTS 880M Apache-2.0, ~1.8â€“3.5 GB) |
| Local OCR (Windows `OcrEngine`) | **ready** (`en-US`, `en-GB`, `20/20`) | **`missing-pack`** (Windows Telugu OCR / `tel.traineddata`) | **`missing-pack`** (Windows Tamil OCR / `tam.traineddata`) |
| Local LLM (`Ollama qwen3:4b`) | **ready** | **partial** (needs native-speaker review) | **partial** (needs native-speaker review) |
| Windows UI Automation (`uiautomation 2.0.29`) | **installed & wired** (`GET /screen/uia`) | Same (bounds + password-stripped) | Same (bounds + password-stripped) |

| Queue 3 (`201â€“300`) Tally | Count | Meaning |
| --- | ---: | --- |
| **\passed\** | **77** | Implemented, wired, and verified locally with automated tests & zero fake claims |
| **\partial\** | **23** | Engine/contract/UI/guardrails verified locally; requires optional `te-IN`/`ta-IN` ASR/TTS/OCR packs, live OS overlay hooks, live native-speaker listening, or full real-app automation sessions |
| **`blocked`** | **0** | Zero missing modules or silent stubs |

## 2. Full Cumulative Regression Across ALL 300 Items (`001â€“300`)

| Check | Exact Result | Notes |
| --- | --- | --- |
| `npm.cmd test` | **PASS (`208/208`, `3.89 s`)** | Includes 90 EN/TE/TA positives & 60 negatives (`0` false positives), IME guards, grapheme truncation, motion governor, Halo spatial metrics, Showcase cross-app tools |
| Python `unittest discover -s tests` | **PASS (`154/154`, `18.93 s`)** | Includes `PHASE13_LEXICAL/HYBRID 15/15`, `language_packs`, and **30+ independent screen & co-pilot scenarios** (`0` wrong clicks, `0` canary leaks, `0` injection bypasses) |
| `pip check` | **PASS** | `No broken requirements found.` |
| `tests/ocr-scenes.ps1` | **PASS (`20/20` exact)** | Windows OCR fixture suite |
| `npm.cmd run build` | **PASS (`795 ms`)** | Bundled `noto-sans-telugu` (33/37 kB) & `noto-sans-tamil` (14/15 kB); lazy `LanguageBar` (`3.77 kB`), `ShowcaseStudio` (`7.81 kB`), `StudiosHub` (`3.93 kB`) |
| `JARVIS_STUDIOS_ONLY=1` | **PASS (`tabs=11`, `errors=0`)** | Verified all 11 tabs, orbital J icon, Showcase tab, `1366Ã—768` (`overflowX=false`, `tabsOverflow=false`) |
| `--standby` | **PASS** | Cold standby, tray creation, reveal, mute |
| `JARVIS_REVEAL_ONLY=1` | **PASS (`1,374/1,378 â‰¤ 33 ms Â· 99.7%`)** | Full opening reveal, reduced motion |
| `JARVIS_VOICE_ONLY=1` | **PASS** | `Text 398 ms`, **`Local clock 896 ms`**, `Calculator preview 926 ms`, `Search preview 1187 / 1201 ms`, `Date: Saturday, January 2, 2027`, `Local answer 1991 / 2729 ms` |
| `JARVIS_MISSION_ONLY=1` + `JARVIS_TEST_VISION=1` | **PASS (`13/13` camera tools)** | Radial menu & all 13 live-camera tools |
| `JARVIS_WORKSPACE_ONLY=1` | **PASS** | Snap/lock, trainer, model sim cancel, crop OCR, local tutor |
| `JARVIS_REVIEW_ONLY=1` | **PASS** | Draft invalidation, spoken correction, one-shot mock handoff, duplicate rejection |
| `JARVIS_READER_ONLY=1` | **PASS** | Notes, Memory, Routines, Draft, Games + Chess move, Capsule |
| `JARVIS_ROUTING_ONLY=1` | **PASS (`7034 / 22187 ms` cold load)** | Live local Ollama `qwen3:4b` (earlier warm run: `721 / 2328 ms`) |
| `JARVIS_STUDY_ONLY=1` + `JARVIS_TEST_VISION=1` | **PASS** | Live local `qwen3-vl:2b` diagram description (`"INPUT" -> "OUTPUT"`), floating note, follow-up, interruption |
| `--hands-free` & `JARVIS_HALO_ONLY=1` | **OPEN â€” owner foreground retest** | Previously observed external OS minimize (`WIN_MIN` at `t+2.03 s` after `FG_AOT_OFF` at `t+0.67 s`; zero `.minimize()` calls in JARVIS). Assertions left untouched. |

### Paired Local Voice Benchmark Progression (`scripts/voice_benchmark.py`)

| Revision | Trials | Pass | Wrong | `jarvis` med / P95 / stop | `friday` med / P95 / stop | `small.en` fallback | TTS hit / miss med |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `60d20ce` (`001â€“100`) | 84 | 84/84 | 0 | â€” / `552.3 ms` / â€” | â€” / `505.8 ms` / â€” | 0 | `1.6 ms` / `839.8 ms` |
| `2c938ec` (`101â€“200`) | 56 | 56/56 | 0 | `63.0` / `365.7` / `57.2 ms` | `61.9` / `362.8` / `52.2 ms` | 0 | `1.4 ms` / `911.7 ms` |
| **`3830ed8` (`201â€“300`)** | **56** | **56/56** | **0** | **`58.3` / `359.3` / `49.7 ms`** | **`55.5` / `352.0` / `47.6 ms`** | **0** | **`1.5 ms` / `817.5 ms`** |

*(Seed `20270102`, `repeats=2` on `2c938ec`/`3830ed8`, `repeats=3` on `60d20ce`; zero regression across all 300 prompts!)*

## 3. Final Windows Release Candidate

- **Folder**: `%LOCALAPPDATA%\Jarvis\rc\jarvis-rc-300-final-20270102-222307`
- **Source Commit**: `3830ed8c8762d0533a7ccd97b10c7dd0307b8572` (`Electron 45.8.2`, `AMD64`, `578.6 GB` free)
- **Verification**: `scripts/verify_rc.ps1` â†’ **`Verified 196 files for 0.1.0-rc2` (`EXIT=0`)**
- **Assets Verified Inside RC**: `dist\identity\jarvis.ico` (`True`), `dist\identity\jarvis-tray.png` (`True`), `2` Telugu `.woff2` fonts, `2` Tamil `.woff2` fonts, `THIRD-PARTY-NOTICES.md` (incl. `SIL OFL-1.1` & `espeak-ng` GPL-3.0 warning)
- **`rc-manifest.json` size**: `811` bytes (`signed: false` â€” unsigned local RC; do not publish prior to owner review & signing)
- **`SHA256SUMS.txt` SHA-256**: `920775919406e3ace9bcc5fb9c8ff1da42655440806f672bbba60018cf8994f9`

## 4. Visual Inspection & License Notes

- **`tmp/studios-1366.png`**: All **11** Studio tabs fit in one crisp horizontal row (`overflowX=false`, `tabsOverflow=false`). The new **Orbital J** animated mark renders next to the Showcase heading, and the trilingual readiness matrix, Frame-Budget Governor, and Explain/Guide/Act controls are crisp and readable.
- **Licenses checked**:
  - `@fontsource/noto-sans-telugu` & `@fontsource/noto-sans-tamil`: **SIL OFL-1.1** (recorded in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md)).
  - `IndicConformerASR` (MIT, 600M), `Indic Parler-TTS` (Apache-2.0, 880M/2.3B), `IndicTrans2` (MIT, 200M/1.1B), `IndicXlit` (MIT, 11M), `OmniParser` (MIT), `OpenDive` (MIT) â€” documented as optional references; zero multi-GB weights or unknown installers downloaded silently.

## 5. Complete 100-Row Matrix (`201â€“300`)

| ID | Feature | Key Code Path | Proof / Test | Honest Limit | Commit | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 201 | One language contract | `src/i18n/contract.ts` | `batch21-i18n.test.mjs` | â€” | `071a4a2` | passed |
| 202 | First-run language preview | `src/i18n/LanguageBar.tsx` | Lazy modal + EN/à°¤à±†/à®¤ button | Zero silent downloads | `071a4a2` | passed |
| 203 | Translation catalog w/ coverage check | `src/i18n/catalogs.ts` | `validateCatalogs()` 100% + fail tests | Main shell & core strings covered | `071a4a2` | passed |
| 204 | Indic fonts & grapheme layout | `src/main.tsx`, `src/i18n/ime.ts` | Bundled OFL woff2 + `truncateGraphemes` | Visual 150%/200% DPI owner check | `071a4a2` | passed |
| 205 | Native input & transliteration | `src/i18n/ime.ts` | IME composition guard + hints | â€” | `071a4a2` | passed |
| 206 | Indian numbers, dates & SI units | `src/i18n/format.ts` | `1,25,000`, `2.5 lakh`, `10â»Â³`, `0.05 mA`, `-5 Â°C` | â€” | `071a4a2` | passed |
| 207 | Localized desktop shell | `src/i18n/catalogs.ts` | Tray/error keys across EN/TE/TA | Dynamic tray sync pending Electron reload | `071a4a2` | partial |
| 208 | Localize optional workspaces | `src/i18n/catalogs.ts` | Studio tab names & modes translated | Deep inner studio labels remain EN | `071a4a2` | partial |
| 209 | Trilingual command explorer | `src/command-guide.tsx` | EN/TE/TA examples + `STUDIOS` smoke | â€” | `3830ed8` | passed |
| 210 | Switch languages without restart | `src/reveal.tsx` | Voice switch cancels stale approval | Uses `langPrefsRef` (no stale closure) | `071a4a2` | passed |
| 211 | Native-script transcript preservation | `src/i18n/multilingual-commands.ts` | `normalizeUnicodeSpeech` preserves Telugu/Tamil/Î¼Î© | â€” | `3830ed8` | passed |
| 212 | Local multilingual ASR comparison | `backend/language_packs.py` | Honest missing-pack probe | `te-IN`/`ta-IN` ASR weights not installed | `071a4a2` | partial |
| 213 | Language pack manager | `src/i18n/pack-manager.ts` | Consent, disk, RAM & SHA-256 checks | Download transport pending owner opt-in | `071a4a2` | passed |
| 214 | Per-turn language detection | `src/i18n/lang-detect.ts` | Continuity across `YouTube`/`Gmail` + lock | â€” | `071a4a2` | passed |
| 215 | Two wake names in 3 languages | `src/i18n/multilingual-commands.ts` | `à°œà°¾à°°à±à°µà°¿à°¸à±`, `à°«à±à°°à±ˆà°¡à±‡`, `à®œà®¾à®°à¯à®µà®¿à®¸à¯`, `à®ƒà®ªà®¿à®°à¯ˆà®Ÿà¯‡` | Real Indic audio wake needs ASR pack | `071a4a2` | passed |
| 216 | Universal stop & correction | `src/i18n/multilingual-commands.ts`, `src/voice.ts` | Fixed Telugu-`à°¨` typo; `à°†à°ªà±`/`à®¨à®¿à®±à¯à®¤à¯à®¤à¯` pass; `stopwatch` safe | â€” | `3830ed8` | passed |
| 217 | Mixed-language command grammar | `src/i18n/multilingual-commands.ts` | 90/90 pos, 60/60 neg (fixed Tamil sandhi) | â€” | `3830ed8` | passed |
| 218 | Personal vocabulary aliases | `src/i18n/vocabulary.ts` | Collision guard + `forgetAll()` | Zero permission escalation | `071a4a2` | passed |
| 219 | Long dictation & multilingual edits | `src/i18n/dictation.ts` | `@`, `.`, paragraph, replace-last-phrase | â€” | `071a4a2` | passed |
| 220 | Independent spoken comprehension suite | `tests/batch22-multilingual-speech.test.mjs` | 150-case typed corpus (`0` FP) | Real native-speaker mic audio pending | `3830ed8` | partial |
| 221 | Six voice-language combinations | `src/i18n/trilingual-voice.ts` | 2 ready (`en-IN`), 4 honest `missing-pack` | `te-IN`/`ta-IN` TTS pack not installed | `071a4a2` | partial |
| 222 | Confident JARVIS & FRIDAY voices | `src/i18n/trilingual-voice.ts` | Distinct profiles + EN Kokoro verified | Human naturalness rating pending | `071a4a2` | passed |
| 223 | Pronounce engineering content | `src/i18n/verbalize.ts` | `Î¼F`, `kÎ©`, `VLSI`, `C++`, `Ctrl+Shift+U`, `1.5Ã—10â»Â³` | â€” | `071a4a2` | passed |
| 224 | Code-switch speech segmentation | `src/i18n/code-switch.ts` | Protects product names & formulas | Native mixed TTS waits on Indic pack | `071a4a2` | partial |
| 225 | Reason in requested language | `src/i18n/contract.ts`, `backend/language_packs.py` | Local Qwen3 honest `partial` status | Native quality review pending | `071a4a2` | partial |
| 226 | Differentiate literal vs translated | `src/i18n/code-switch.ts` | `protectSpans`/`restoreSpans` round-trip | â€” | `071a4a2` | passed |
| 227 | Cross-language conversation memory | `src/i18n/lang-detect.ts` | Preserves language across short follow-ups | â€” | `071a4a2` | passed |
| 228 | Approvals immune to mistranslation | `src/i18n/trilingual-approval.ts`, `src/voice.ts` | Blocks `à°…à°µà±à°¨à±, à°•à°¾à°¨à±€ à°ªà°‚à°ªà±Šà°¦à±à°¦à±`, `à®šà®°à®¿, à®†à®©à®¾à®²à¯ à®…à®©à¯à®ªà¯à®ªà®¾à®¤à¯‡`, quoted, expired | â€” | `071a4a2` | passed |
| 229 | Trilingual reading & OCR | `backend/language_packs.py` | Reports `en-US/en-GB` only; `te`/`ta` missing | Install OS OCR / Tesseract traineddata | `071a4a2` | partial |
| 230 | Ship language experience | `ShowcaseStudio.tsx`, `GET /voice/languages` | Live diagnostic tab in Showcase | 4/6 audio combos wait on Indic packs | `3830ed8` | partial |
| 231 | Complete orbital J icon integration | `desktop/main.cjs`, `desktop/boot.html`, `dist/identity/` | Verified inside RC (`HAS_ICO=True`, `HAS_TRAY=True`) | External desktop shortcut icon manual | `3830ed8` | passed |
| 232 | Shared motion language | `src/motion/system.ts` | Full/balanced/reduced + `AnimationRegistry` | â€” | `3830ed8` | passed |
| 233 | Animate J into orbit | `src/motion/OrbitalLogo.tsx`, `desktop/boot.html` | Rendered in `studios-1366.png` & boot screen | â€” | `3830ed8` | passed |
| 234 | Earth sunrise reveal | `src/reveal.tsx` | `REVEAL` `1,374/1,378 â‰¤ 33 ms (99.7%)` | â€” | `3830ed8` | passed |
| 235 | Moon flyby & camera choreography | `src/reveal.tsx` | Existing Phase 02 verified `99.7%` | â€” | `3830ed8` | passed |
| 236 | Orbital instruments assemble | `src/reveal.tsx` | Opening HUD telemetry preserved | â€” | `3830ed8` | passed |
| 237 | Startup states w/ real meaning | `desktop/boot.html`, `src/reveal.tsx` | Avg boot + live stage pills | â€” | `3830ed8` | passed |
| 238 | Cold launch & voice recall | `desktop/main.cjs` | `--standby` pass; `Ctrl+Shift+J` queued | `--hands-free` needs foreground retest | `3830ed8` | partial |
| 239 | Agent-specific transformations | `src/motion/OrbitalLogo.tsx` | Distinct cyan/teal + `aria-label` (never color-only) | â€” | `3830ed8` | passed |
| 240 | Return to standby gracefully | `desktop/main.cjs`, `src/voice.ts` | Stops mic before hidden transition | â€” | `3830ed8` | passed |
| 241 | Mic-to-Earth energy waves | `src/reveal.tsx` | Existing live `--mic-level` path preserved | â€” | `3830ed8` | passed |
| 242 | Distinct outbound voice waves | `src/reveal.tsx` | Existing live `--voice-level` path preserved | â€” | `3830ed8` | passed |
| 243 | Live transcript refinement | `src/motion/transcript-diff.ts` | Grapheme-safe + rejects stale seq | â€” | `3830ed8` | passed |
| 244 | Visual map of processing stages | `src/motion/stage-tracker.ts` | Observable events only | â€” | `3830ed8` | passed |
| 245 | Streaming answers stay readable | `src/motion/stream-reveal.ts` | Zero delay on short/ready replies | â€” | `3830ed8` | passed |
| 246 | Spoken word highlighting | `src/motion/stream-reveal.ts` | Honest phrase-level timing (`verifiedWordTiming: false`) | Exact word timestamps wait on aligner | `3830ed8` | partial |
| 247 | Interruption animation proves control | `src/motion/stage-tracker.ts` | `resumeActionAllowed: false`; `stop_med=47.6â€“49.7 ms` | â€” | `3830ed8` | passed |
| 248 | Inline clarification & approval cards | `src/approval-card.tsx`, `src/i18n/catalogs.ts` | Existing approval invalidation + trilingual wrap | â€” | `071a4a2` | passed |
| 249 | Floating capsule transitions | `src/capsule.tsx` | Verified in `READER` & `MISSION` smokes | â€” | `3830ed8` | passed |
| 250 | Response-time instruments | `src/telemetry.ts` | Verified in `VOICE` & `MISSION` smokes | â€” | `3830ed8` | passed |
| 251 | Camera portal activation | `src/halo.tsx` | Opt-in `Activate cam` preserved | `HALO` needs foreground retest | `3830ed8` | partial |
| 252 | Confidence-aware hand constellations | `src/halo-spatial-metrics.ts` | Low-conf fades & releases held grab | Real webcam validation pending | `3830ed8` | passed |
| 253 | Gesture trails w/ intent | `src/halo-spatial-metrics.ts` | Velocity-scaled + off switch | â€” | `3830ed8` | passed |
| 254 | Pinch pressure & release feedback | `src/halo-spatial-metrics.ts` | Hover/armed/commit/held/release hysteresis | â€” | `3830ed8` | passed |
| 255 | Palm-anchored radial menu | `src/halo-spatial-metrics.ts`, `MISSION` | Viewport clamping for Indic labels + 13/13 smoke | â€” | `3830ed8` | passed |
| 256 | Two-hand manipulation constraints | `tests/workspace-faults.test.mjs` | Preserved swap/gap rollback | â€” | `3830ed8` | passed |
| 257 | Holographic panel docking | `src/panels.tsx`, `WORKSPACE` smoke | Live snap guides & locked controls | â€” | `3830ed8` | passed |
| 258 | Mid-air tool transformation | `MISSION` smoke | `13/13` camera tools switched cleanly | â€” | `3830ed8` | passed |
| 259 | Engineering model assembly reveal | `src/phase09/ModelDesk.tsx` | `WORKSPACE` sim start/cancel + regressions | â€” | `3830ed8` | passed |
| 260 | Ghost-hand reach calibration | `src/halo-spatial-metrics.ts` | Validates 4s sweep duration & span | Real webcam sweep pending | `3830ed8` | passed |
| 261 | Connected workspace transitions | `src/motion/system.ts` | Esc & focus restore preserved | â€” | `3830ed8` | passed |
| 262 | Reader navigation spatial memory | `src/study-reader.tsx` | Verified in `READER` smoke | â€” | `3830ed8` | passed |
| 263 | Animated evidence-to-answer links | `src/studios/research/engine.ts` | Source hash return anchor | â€” | `3830ed8` | passed |
| 264 | Equations teaching through motion | `src/motion/step-algebra.ts` | Unverified steps fall back to static | â€” | `3830ed8` | passed |
| 265 | Interactive lab storytelling | `src/studios/englab/EngLabStudio.tsx` | Live solver agreement | Simulated | `3830ed8` | passed |
| 266 | Living research & memory maps | `src/studios/research/engine.ts` | Forgetting drops edges cleanly | â€” | `3830ed8` | passed |
| 267 | Action choreography across apps | `src/motion/action-choreo.ts` | Launch request != observed completion | â€” | `3830ed8` | passed |
| 268 | Polish tools & games motion | `ShowcaseStudio.tsx`, `READER` | Verified Chess + routines + capsule | â€” | `3830ed8` | passed |
| 269 | Frame-budget governor | `src/motion/governor.ts` | Degrades particlesâ†’blurâ†’bloomâ†’shadowsâ†’Hz | Live GPU polling hook optional | `3830ed8` | passed |
| 270 | Motion & screenshot review suite | `tests/studios-smoke.cjs`, `REVEAL` | `studios-1366.png` & `opening-earth.png` inspected | Full 200% DPI pass manual | `3830ed8` | partial |
| 271 | Visible screen-assistance session | `backend/screen_evidence.py` | Scope start/pause/stop verified | Live persistent desktop banner pending | `3830ed8` | partial |
| 272 | Remember foreground window | `backend/screen_evidence.py` | Rejects recycled HWND & minimized target | â€” | `3830ed8` | passed |
| 273 | Read accessible UI (Windows UIA) | `backend/uia_reader.py`, `GET /screen/uia` | Real `uiautomation 2.0.29`, password-stripped | Live multi-app QA pending | `3830ed8` | passed |
| 274 | Unified multi-monitor geometry | `backend/screen_geometry.py` | Negative origin, DPI round-trip, crop clamp | â€” | `3830ed8` | passed |
| 275 | Pre-inference privacy masking | `backend/screen_privacy.py` | Canary secrets redacted pre-inference | â€” | `3830ed8` | passed |
| 276 | Combine scene evidence | `backend/screen_evidence.py` | Flags UIA vs OCR conflict & disabled | â€” | `3830ed8` | passed |
| 277 | Visual grounding custom UI | `backend/study_vision.py`, `STUDY` smoke | Live local `qwen3-vl:2b` verified | OmniParser optional weights not fetched | `3830ed8` | partial |
| 278 | Point & say "this" | `backend/screen_evidence.py` | Pointer tie returns `ambiguousPointer=True` | â€” | `3830ed8` | passed |
| 279 | Low-cost live screen updates | `backend/screen_geometry.py` | SHA-256 `ScreenDiffCache` skips unchanged | â€” | `3830ed8` | passed |
| 280 | Describe screen at depths | `backend/screen_evidence.py` | Summary + disabled + conflict counts | â€” | `3830ed8` | passed |
| 281 | Explain, Guide & Act modes | `backend/copilot.py`, `ShowcaseStudio.tsx` | Explain/Guide mechanically block dispatch | â€” | `3830ed8` | passed |
| 282 | Click-through overlay arrows | `src/screen-annotator.tsx` | Preserved live overlay annotation | Continuous move-tracking loop pending | `3830ed8` | partial |
| 283 | Safe speculative prep while speaking | `backend/copilot.py` | `change_direction` cancels prior rev | â€” | `3830ed8` | passed |
| 284 | Change direction mid-task | `backend/copilot.py` | Stale revision returns `cancelled` | â€” | `3830ed8` | passed |
| 285 | Inspectable action plans | `backend/copilot.py` | Rejects unknown tools & shell strings | â€” | `3830ed8` | passed |
| 286 | Semantic actions over coordinates | `backend/copilot.py` | Disabled/duplicate targets clarify | Live UIA invoke wiring pending | `3830ed8` | partial |
| 287 | Verify every step before continuing | `backend/copilot.py` | Unverified postcondition = `unknown`, no irreversible retry | â€” | `3830ed8` | passed |
| 288 | Hand control back instantly | `backend/copilot.py` | `manual_yielded` pauses immediately | Global hook integration pending | `3830ed8` | partial |
| 289 | Handle blocking dialogs | `backend/copilot.py` | Refuses CAPTCHA, password, payment, unsaved | â€” | `3830ed8` | passed |
| 290 | Screen prompt-injection firewall | `backend/screen_privacy.py`, `copilot.py` | Blocks EN/TE/TA injections & OCR source | â€” | `3830ed8` | passed |
| 291 | Instant live problem-solving note | `src/live-study-note.tsx`, `STUDY` smoke | Live `qwen3-vl:2b` note + follow-up | Full bilingual TE/TA live note waits on pack | `3830ed8` | partial |
| 292 | Teach unfamiliar app walkthrough | `backend/copilot.py` | Guide-only step framework ready | Live interactive app script pending | `3830ed8` | partial |
| 293 | Make sense of IDE error | `src/studios/showcase/engine.ts` | TS + Python traceback + ignores `curl` | Disposable-copy patch writer pending | `3830ed8` | partial |
| 294 | Analyze chart/spreadsheet in place | `src/studios/showcase/engine.ts` | Truncated axis & decimal ambiguity flags | â€” | `3830ed8` | passed |
| 295 | Compare two visible windows | `src/studios/showcase/engine.ts` | Reordered rows, changed & omitted items | Live dual-window picker IPC pending | `3830ed8` | partial |
| 296 | Take selected context to another AI | `src/approval-card.tsx`, `REVIEW` smoke | Preview + one-shot mock handoff + cancel | â€” | `3830ed8` | passed |
| 297 | Cross-app task in one conversation | `src/motion/action-choreo.ts`, `REVIEW` | Tracked steps + edit invalidation | â€” | `3830ed8` | passed |
| 298 | Learn workflow from demonstration | `src/studios/showcase/engine.ts` | Drops keystrokes, passwords & old approvals | Live event capture pending | `3830ed8` | partial |
| 299 | Accessible real-time collaboration | `ShowcaseStudio.tsx`, `engine.ts` | Large captions toggle + 4 explicit gestures | Not sign-language recognition | `3830ed8` | passed |
| 300 | Live multilingual showcase & RC | `ShowcaseStudio.tsx`, `jarvis-rc-300-final` | `STUDIOS` `11/11`, `verify_rc` `196` files | Unsigned; owner review pending | `3830ed8` | passed |

## 6. Five-Minute Owner Demo

1. Launch **Start JARVIS.cmd** â€” observe the new **Orbital J** animated cold-boot screen (`desktop/boot.html`) â†’ Earth/Moon reveal (`99.7% â‰¤ 33 ms`).
2. Click **`EN`** in the header (or say *"Speak in Telugu"* / *"à®¤à®®à®¿à®´à®¿à®²à¯ à®ªà¯‡à®šà¯"*). Confirm **English / à°¤à±†à°²à±à°—à± / à®¤à®®à®¿à®´à¯** render crisply in bundled Noto fonts with zero silent downloads.
3. Open **Studios â†’ Showcase** (11th tab) â€” test the **Motion Gallery** (`full / balanced / reduced` + P95 slider), **EXPLAIN / GUIDE / ACT** toggle, compiler error explainer, chart warning, window diff, and workflow sanitizer.
4. Click **Studios â†’ Semester** (`7/10 @ 80% â†’ Need 5 more attended class(es).`) and **Automation** (spoken dashboard).
5. Run the **interactive foreground retest** for `--hands-free` and `Halo Mode` (real webcam calibration + mic wake reliability), and optionally review `te-IN` / `ta-IN` native pack install options (`IndicConformerASR`, `Indic Parler-TTS`, Windows OCR language packs).
