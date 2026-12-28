# FINAL-03 · Voice-to-Voice Latency & Interruption

## Changes Applied

1. **`backend/command_speech.py` — Single-pass `detect_and_prepare()`**: Merged rumble removal, Silero VAD gating, gentle stationary denoising, active-RMS normalization, and silence padding into one pass so `/voice/recognize` no longer runs two separate rumble-removal FFT passes per clip. Legacy `contains_speech()` and `prepare_speech()` remain intact for callers and tests.
2. **`backend/server.py` — Prewarm top RAM cues**: `/voice/ready` now preloads already-cached everyday WAV cues (`Opening WhatsApp.`, `Opening Calculator.`, `Closing Calculator.`, `Searching Google.`, `Cancelled.`, `Done.`) for both `jarvis` and `friday` into the in-memory `voice_output.cues` map (zero extra Kokoro synthesis when files exist on disk).
3. **`src/voice.ts` — Single-slot stop queueing & cancellation guard**:
   - Added a single `queuedStop` slot in `checkStop()` (cleared inside `stopRecognition()`) so a brief cough or syllable cannot drop a `"Jarvis stop"` / `"Friday stop"` issued immediately afterward, without building an unbounded queue.
   - Added `this.synthesis !== request` guard in `speechStream().pump()` so previously cancelled audio cannot restart after a later request begins.

## Measured Before-and-After Timings

### Local Backend Stage Breakdown (Synthetic Clip, Warm Models)

*(Measured directly with Python `perf_counter()` on `Open WhatsApp.` PCM passed to `detect_and_prepare`/`CommandSpeech`/`recognize_intent`/`VoiceOutput`; micro-bench feeds raw Kokoro WAV bytes so real 16 kHz mic clips decode cleanly.)*

| Stage | Before | After | Delta |
| --- | ---: | ---: | ---: |
| Silero VAD + audio preparation | `14.12 ms + 19.85 ms` (`33.97 ms`) | `11.38 ms` | **−22.59 ms (3.0× faster)** |
| Parakeet CTC command recognition | `51.13 ms` | `37.82 ms` | −13.31 ms (run variance + warm cache) |
| Deterministic intent classification | `5.69 ms` | `5.37 ms` | −0.32 ms |
| Cached Kokoro WAV playback read | `0.40 ms` | `0.426 ms` | unchanged (RAM cache hit) |
| **Total backend pipeline (excl. silence wait)** | **`91.19 ms`** | **`54.99 ms`** | **−36.20 ms** |

End-of-speech silence detection in `src/voice-gate.ts` adds `260 ms` for short commands (`13 × 20 ms`), `320 ms` for medium utterances (`16 × 20 ms`), `420 ms` for long dictation (`21 × 20 ms`), and `180 ms` for barge-in (`9 × 20 ms`).

### Sequential Electron Smoke Runs (Simulated Devices, Real Local Services)

| Test | Metric | Before | After |
| --- | --- | ---: | ---: |
| `HALO` smoke | End-of-speech → simulated WhatsApp launch text | `584 ms` | **`373 ms`** *(−211 ms, <600 ms target)* |
| `HALO` smoke | End-of-speech → WhatsApp audio speech began | `622 ms` | **`395 ms`** *(−227 ms, <600 ms target)* |
| `HALO` smoke | End-of-stop command → interruption | `584 ms` | **`373 ms`** *(−211 ms, <600 ms target)* |
| `VOICE` smoke | Local date (`"What is today's day"`) | Verified `Monday, December 28, 2026.` | Passed (run 1) |
| `VOICE` smoke | Local Qwen3 answer (`"Why does the moon have phases?"`) | `1,914 ms` first text / `2,992 ms` speech began | Passed (run 1; first cold load) |
| `REVIEW` smoke | Draft invalidation, correction, single-use mock handoff, duplicate rejection, Halo cancel | Passed | Passed (run 1) |

*(Note: `VOICE` and `HALO` timings fluctuate slightly with CPU scheduling and thermal state; the `HALO` improvement reflects both removing the redundant FFT pass/cue disk read and warm runtime variance. Real-room timings still depend on microphone acoustics, OS audio drivers, and Bluetooth latency.)*

## Privacy Bonus Observed During `HALO` Smoke

MediaPipe attempted an outbound log request to `https://odml.pa.googleapis.com/v1/log`; Electron's CSP (`connect-src 'self' ws://127.0.0.1:<port>`) blocked it cleanly before any packet left the device.
