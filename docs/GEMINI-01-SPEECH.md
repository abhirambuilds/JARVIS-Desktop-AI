# Phase 05 Speech Recognition Improvements (`GEMINI-01-SPEECH`)

## Summary of Changes

All changes stay 100% local and free (no cloud calls, no new Python/Node dependencies, no cinematic UI changes, no Phase 06 work, no commits/pushes). Built directly on Codex's existing Silero VAD, Parakeet (`sherpa-onnx`), Whisper (`tiny.en` / `small.en`), and greeting-validation work.

### Files Modified
- [command_speech.py](../backend/command_speech.py)
  - Added pure-NumPy signal conditioning: `remove_rumble()` (DC removal + 90 Hz smooth high-pass filter), `suppress_stationary_noise()` (STFT 15th-percentile stationary noise suppression with `0.25` gain floor, automatically skipped on clean clips), `normalize_speech()` (active-speech RMS targeting `0.10`, capped gain `12×`), and `prepare_speech()` (`100 ms` leading / `200 ms` trailing silence pad for NeMo CTC edges).
  - Updated `contains_speech()` to strip DC offset and sub-85 Hz rumble before Silero VAD scoring.
  - Fixed `greeting()` punctuation normalization (`"Hey, there!"` now matches `"hey there"`).
  - Added `is_phantom()` for common standalone Whisper silence/noise hallucinations (`"you"`, `"thank you"`, `"thanks for watching"`, `"[Music]"`, `"subtitles by..."`, etc.).
  - Added `collapse_repetitions()` to detect and collapse runaway decoder repetition loops (e.g., `"Friday, Friday, ..."` ×100 observed under keyboard-noise mixing).
- [workload.py](../backend/workload.py)
  - Switched `Speech.recognize()` to share `prepare_speech()` (`pre_pad=1600`, `post_pad=1600`).
  - Added `compression_ratio_threshold=2.2` and `collapse_repetitions()` loop rejection (returns `""` if looped).
  - Updated hotwords so `name_hint=True` covers `Jarvis, Friday, wake up, systems check, daily briefing`, and `name_hint=False` covers core commands without warping non-name speech toward only the wake-check phrase.
- [server.py](../backend/server.py)
  - Expanded `quick_command()` for observed wake-name variants, `"Jarvis, wake up, open WhatsApp"`, `"Hello/Hi Jarvis/Friday"`, `"So command"` (matching `src/desk-commands.ts`), Halo Desk variants, and clock phrases, while keeping questions, numbers, and search queries on the full recognizer.
  - Added `is_destructive_command()` so `tiny.en` alone cannot trigger destructive/state-changing actions (`close`, `quit`, `exit`, `shut down`, `switch off`, `power off`, `mute`, `background mode`, `hide jarvis/friday/window`, `yes`/`confirm`) when Parakeet is available and disagrees.
  - Passed `name_hint=(hint == "name")` and trailing silence (`+ bytes(8320)`) to `quick_input.recognize()`.
  - Added `is_phantom()` filtering on Parakeet, `tiny.en`, and `small.en`, and tightened `hint == "stop"` fast-return to explicit stop phrases or corroborated commands.
- [voice-gate.ts](../src/voice-gate.ts)
  - Replaced static upward-locked noise floor with minimum-statistics stationary-noise adaptation (`windowMin`/`windowMax` over `35` frames / `700 ms`, faster upward adaptation when `windowMax / windowMin < 3.0`, clamped `[0.0012, 0.045]`).
  - Added `VoiceGate.observeNoise(pcm)` so Silero-rejected clips raise the gate floor toward real room noise.
  - Added idle keyboard-click suppression (`keyClick`) and 2-frame (`40 ms`) onset confirmation while preserving `260 ms` pre-roll and clap detection.
  - Added evidence-based wake-name variants (`jarvs`, `jaarvis`, `jarvest`, `jarvous`, `fryday`), `hi`/`hello` address prefixes, and additional safe command starters (`go to sleep`, `sleep`, `standby`, `help`, `status`, `stop`, `be quiet`, `no`, `retry camera`, `toggle mute`, `halo desk`, `commands`) without matching incidental mentions.
  - Added `isSelfEcho(heard, spoken)` to suppress acoustic echo of assistant playback while always preserving explicit addressed interruptions (e.g., `"Jarvis, stop"`, `"Friday, stop"`) and distinct follow-up commands.
- [voice.ts](../src/voice.ts)
  - Fed `ignored: true` clips back into `gate.observeNoise(clip.pcm)`.
  - Tracked `activeSpoken`, `lastSpoken`, and `lastSpokenAt` to suppress speaker echo during playback (`checkStop`) and within a `1000 ms` post-playback tail window in `listening` mode without blocking real barge-in or distinct commands.
  - Short-circuited `checkStop()` on `ignored` or empty transcripts.

### Tests Added / Updated
- [tests/voice-gate.test.mjs](../tests/voice-gate.test.mjs) (new): adaptive fan-noise floor, `observeNoise()` feedback & upper clamp, keyboard-click rejection, clap + quiet-speech preservation, wake variants & false-match rejection, `isSelfEcho()` barge-in preservation.
- [tests/test_voice_filter.py](../tests/test_voice_filter.py) (extended): 17 synthetic non-speech VAD checks, greeting/phantom/repetition checks, signal-conditioning unit checks, `quick_command()` & `is_destructive_command()` checks, and local Kokoro end-to-end checks for both `jarvis` (`am_onyx`) and `friday` (`bf_isabella`) voices under clean and fan-noise conditions.

## Measured Results (Synthetic Audio & Local Models)

All audio tests used Kokoro `am_onyx` (`jarvis`) and `bf_isabella` (`friday`) at 16 kHz with 260 ms leading/trailing silence, plus synthetic fan noise (`amp=0.025`, `0.05`), quiet gain (`0.15×`), keyboard bursts (`amp=0.18`/`0.35`), chimes, tones, and claps.

### Preprocessing Overhead
- `remove_rumble` + `suppress_stationary_noise` + `normalize_speech` + silence padding: **4.98 ms avg** per clip.

### Before vs After (Individual Model Observations)
| Case (`jarvis` voice unless noted) | Before | After |
| --- | --- | --- |
| `Jarvis` (clean, Parakeet) | `'JarvS'` | `'Jarvis'` |
| `Friday` (clean, Parakeet) | `'F I they'` | `'Friday'` |
| `Jarvis wake up` (clean, Parakeet) | `'JAarvis Wake up'` | `'Jarvis wake up'` |
| `Open WhatsApp` (clean, Parakeet) | `"Open what'sA"` | `'Open WhatsApp'` |
| `Close Calculator` (clean, Parakeet) | `'ClOS calculator'` | `'Close calculator'` |
| `Jarvis` (`fan_0.025`, Parakeet) | `'the lararbest'` | `'Jarvous'` (mapped to `'jarvis'`) |
| `Stop` (`fan_0.025`, `tiny.en`) | `'dog'` | `'Stop.'` |
| `Friday` (`friday` voice, `kbd_mix`, `tiny.en`) | `'Friday, Friday, ...'` (100+ repeats) | `'Friday'` |
| Non-speech VAD false positives | 0 / 17 | 0 / 17 |

### Post-Change Full Pipeline Benchmark (`Parakeet → tiny.en → small.en`)
| Suite | Accuracy | Avg Latency | Median Latency | Stage Split |
| --- | ---: | ---: | ---: | --- |
| Clean `jarvis` (23 phrases) | **22 / 23** | 310 ms | **57 ms** | 17 parakeet, 4 tiny, 2 small |
| Clean `friday` (23 phrases) | **23 / 23** | 227 ms | **68 ms** | 18 parakeet, 4 tiny, 1 small |
| Degraded `jarvis` (36 clips) | **35 / 36** | 331 ms | **180 ms** | 18 parakeet, 15 tiny, 3 small |
| Degraded `friday` (36 clips) | **36 / 36** | 84 ms | **64 ms** | 34 parakeet, 2 tiny |

The 2 misses in 118 pipeline trials were:
1. Clean `jarvis`: `"Search Google for Kirchhoff's laws"` → `"Search Google for Kerchhoff's Laws."` (phonetic spelling on `small.en`).
2. Degraded `jarvis` (`fan_0.05`): `"Stop"` → Parakeet returned `'No'`, which matched `quick_command('No')` before `tiny.en` could double-check it.

### Test & Build Verification
- `npm test`: **32 / 32 passed** (`167 ms`).
- `npm run build` (`tsc --noEmit && vite build`): **passed** (`441 ms`).
- Python unittest suite (`test_*.py`, incl. 22 Kokoro end-to-end subtests): **29 / 29 passed** (`12.15 s`).

## Remaining Limitations & Honest Notes
- **Indian English accent not directly benchmarked:** Installed Kokoro v1.0 provides US/UK English voices (`am_onyx`, `bf_isabella`) only; real microphone recordings with your natural Indian English pronunciation are still needed to validate wake/command accuracy and tune any further aliases.
- **`hint == "stop"` short-circuit on `'No'`:** When heavy fan noise causes Parakeet to mishear `"Stop"` as `"No"`, `quick_command('No')` returns early during barge-in checks instead of consulting `tiny.en`.
- **Rare proper-noun spelling:** `"Kirchhoff's"` was spelled `"Kerchhoff's"` once on `small.en` for the `jarvis` voice; adding domain-specific spelling isn't generalized.
- **Speaker bleed & nearby voices:** `isSelfEcho()` suppresses echoed playback phrases (and preserves explicit addressed barge-in), but cannot distinguish a nearby human speaker from you.
- **Desktop / Electron live smoke tests not re-run in this pass:** Only unit tests, frontend build, and direct local-model synthetic-audio benchmarks were executed.
- **Untested real-room conditions:** Overlapping TV/music speech, Bluetooth A2DP echo latency >1 s, and very distant microphones remain unmeasured until tested on the actual laptop setup.
