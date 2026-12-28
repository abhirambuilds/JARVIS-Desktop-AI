# Phase 03–05 Intelligence, Correctness & Responsiveness (`GEMINI-02-INTELLIGENCE`)

## Root Cause of the Failed Date Test

The failing recognized transcript was **`"What is today is day?"`**.
- `normalizeSpeech()` produced `"what is today is day"`.
- In [clock.ts](../src/clock.ts), stripping `"what is "` left `"today is day"`, which did **not** match `/^today(?: date| day)?$/` because ASR emitted `"today is"` instead of `"today's"` (and `"day"` instead of `"date"`).
- As a result, `clockReply()` returned `null`, falling through to local Qwen3:4b, which invented a 2024 date.
- Separately, [routing.py](../backend/routing.py) only checked 8 exact strings in `DIRECT`, so `"What is today's date?"`, `"What is today is day?"`, tomorrow/yesterday, month/year, and arithmetic questions bypassed direct handling and went to the LLM.

## Changes Made

All existing Phase 05 speech improvements and Codex changes were preserved. No API keys or personal data were accessed, no additional agents were added, and nothing was committed or pushed.

- **[clock.ts](../src/clock.ts)**
  - Added normalization for `"to day"` → `"today"`, `"today|tomorrow|yesterday is|s date|day|time"` → `"$1 $2"` (strictly scoped before `date`/`day`/`time` so `"Today is my birthday"` and `"Today is a great day"` remain `null`).
  - Added deterministic local Windows-clock handlers for `this month`/`this year`, `month and year`, `next month`/`last month` (safe month-1 rollover), `next year`/`last year`, `day after tomorrow`, and `day before yesterday`.
  - Fixed `month and year(?: is it| are we in)?` and optional `the ` before `day after tomorrow` / `day before yesterday`.
- **[local-math.ts](../src/local-math.ts)** (new)
  - `safeMathReply(raw)`: zero-`eval`, zero-`Function` recursive-descent arithmetic evaluator supporting `+`, `-`, `*`, `/`, `%`, `^`, parentheses, unary signs, spoken forms (`plus`, `minus`, `times`, `multiplied by`, `divided by`, `mod`, `percent of`, `% of`, `squared`, `cubed`, `square root of`), with depth (`12`), exponent (`|exp| <= 20`), magnitude (`1e15`), and division-by-zero guards. Rejects code-injection strings and non-math prose.
  - `unsupportedRealtimeReply(words)`: honestly admits lack of live internet data for current weather, temperature, latest/breaking/today's news, stock/share/crypto/bitcoin/exchange prices, live scores, recent match results, traffic, flight status, and trending queries without hijacking explicit `search`/`google`/`open` commands.
- **[routing.py](../backend/routing.py)**
  - Added matching deterministic `clock_reply()`, AST-whitelisted `safe_math_reply()` (strict `ast.parse(..., mode="eval")` whitelist, no `eval()`/`exec()`), and `unsupported_realtime_reply()` directly inside `action_for()` / `run_action()`.
  - Added `"calendar"`, `"math"`, and `"realtime"` to the strict `LocalAction.tool` literal (`extra="forbid"`, `NoArguments`, `strict=True`).
  - Preserved `mode == "study"` local-only priority, Groq consent/redaction rules, and both `jarvis`/`friday` persona prompts.
  - Added grounding instructions to `PROMPT` and `SHORT_PROMPT` forbidding fabricated current dates, times, weather, news, prices, or live scores.
- **[server.py](../backend/server.py)**
  - Expanded `quick_command()` for `"to ?day(?: is| s)? (?:date|day)"`, tomorrow/yesterday variants, `this/next/last month|year`, and `day after tomorrow` / `day before yesterday`.
  - Fixed the Assignment 1 barge-in edge case: when `hint == "stop"`, Parakeet only short-circuits on explicit `_is_stop_phrase(first)` so a misheard `'No'` in heavy fan noise falls through to `tiny.en`.
- **[voice-gate.ts](../src/voice-gate.ts)**
  - Extended `stopCommand()` to recognize trailing agent names (`"Stop, Jarvis."`, `"Stop speaking, Friday."`, `"Be quiet, Jarvis."`).
- **[voice.ts](../src/voice.ts)**
  - Wired `safeMathReply(text)` (using raw `text` so decimal points and operators like `2.5 + 1` stay intact) and `unsupportedRealtimeReply(words)` into `localReply()`, after `TaskFlow` so active drafts/prompts are never intercepted.
  - Improved `speechStream()` chunking to prefer natural sentence/clause boundaries (`18–96` chars) and fall back to `8–10` words while trimming dangling prepositions/articles/conjunctions, instead of breaking after `5` words with a forced comma.
  - Added missing post-`await` `request.signal.aborted` checks in `speechStream()` so a cancelled synthesis fetch cannot queue stale audio or poison playback state.

### Tests Added / Updated
- [tests/clock.test.mjs](../tests/clock.test.mjs): exact `"What is today is day?"`, `"What is today is date?"`, `"What is to day's day?"`, tomorrow/yesterday `is` variants, non-clock safety, and extended calendar rollovers.
- [tests/local-math.test.mjs](../tests/local-math.test.mjs) (new): arithmetic accuracy, division by zero, unsafe-input rejection, and live-data refusal vs explicit search passthrough.
- [tests/voice-gate.test.mjs](../tests/voice-gate.test.mjs): trailing-agent `stopCommand()` checks (`"Stop, Jarvis."`, `"Stop speaking, Friday."`).
- [tests/test_routing.py](../tests/test_routing.py): backend `clock_reply`, AST `safe_math_reply`, `unsupported_realtime_reply`, `decide()` direct routing, and end-to-end `Router.run()` verification that calendar/math/realtime skip both local LLM and Groq.

## Measured Results

Note: `ELECTRON_RUN_AS_NODE=1` was set in the shell environment; it was cleared locally per command before running Electron smoke tests.

### Automated Suites
- `npm test`: **37 / 37 passed** (`182 ms`).
- `npm run build` (`tsc --noEmit && vite build`): **passed** (`630 ms`).
- Python unit tests (`test_*.py`, incl. routing & 22 Kokoro end-to-end subtests): **31 / 31 passed** (`15.46 s`).

### Electron Smoke Tests (Windows Clock + Both Synthetic Voices)
1. **Targeted date smoke** (`JARVIS_VOICE_ONLY='1'`, `JARVIS_DATE_ONLY='1'`): **passed** (`17 s`)
   - `Clock check jarvis What is today's day? FRIDAY Today is Monday, December 28, 2026.`
   - `Clock check friday What is today's date FRIDAY Today is Monday, December 28, 2026.`
   *(Note: both synthetic voices spoke the question into the mic pipeline; Friday was the active UI speaker per existing `voice-smoke.cjs` behavior, and both resolved to the Windows clock date `Monday, December 28, 2026.`)*
2. **Full independent voice smoke** (`JARVIS_DATE_ONLY` cleared, `JARVIS_VOICE_ONLY='1'`): **passed** (`1m 16s`)
   - `Date test What is today's day FRIDAY Today is Monday, December 28, 2026.`
   - `Local answer Text 1660 ms / Speech began in 2942 ms` (`"Why does the moon have phases?"` via live local Qwen3:4b + Kokoro TTS).
   - Verified: study picker preview, spoken launch & search, both agents, wake phrases, clap gates, signature commands, named interruption (`"Friday, stop."`, `"Jarvis, stop."`), local Qwen3 answer, sleep, mute, and shortcut.

## Performance Target Comparison (Honest Assessment)
- **Common command / clock / math acknowledgement (`< 500 ms` goal):** Met in direct/Parakeet paths (`57–68 ms` median ASR from Assignment 1 + `< 1 ms` deterministic clock/math/realtime reply, zero LLM calls).
- **Simple local LLM question first text (`< 1.5 s` goal):** Measured **1,660 ms** on live Qwen3:4b (`~160 ms` above goal; deterministic clock/math/realtime now avoid the LLM entirely).
- **First speech on local LLM question (`< 2.0 s` goal):** Measured **2,942 ms** (compared to `2,384–2,493 ms` previously noted in `docs/PHASE-05.md`). The `+450–550 ms` delta is the direct trade-off of waiting for a natural sentence/clause boundary or `8–10` words instead of splitting awkwardly at `5` words.

## Remaining Limitations
- First-speech latency on free-form local Qwen3 answers (`2.94 s`) exceeds the `2.0 s` goal on this laptop because Qwen3 token generation (`~1.66 s` to first text) plus waiting for a natural clause/sentence plus Kokoro synthesis sums past `2 s`. Faster clause-length tuning could trim ~300–500 ms if desired, at the cost of shorter opening phrases.
- Complex/wordy calendar phrasing (e.g., `"How many days until Christmas?"`, `"What date was last Tuesday?"`) and natural-language math beyond straightforward arithmetic still fall through to Qwen3:4b.
- Multi-word real-time queries not matching `_REALTIME_RE` / `realtimePattern` still rely on the updated system prompt's honesty instruction rather than a deterministic guard.
- Real microphone testing with Indian English speech and live room acoustics remains pending.
