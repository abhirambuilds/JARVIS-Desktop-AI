# FINAL-02 · Speech Recognition Quality (Phases 03–05)

## Pipeline Changes

1. **`src/desk-commands.ts`**
   - Normalized casing and punctuation inside `deskAction()` so raw callers (e.g. `"Show Commands"`) match reliably.
   - Added optional wake-name stripping strictly for read-only guide commands (`guide`, `dismiss`, `apps`, `tasks`, `tools`) so `"Jarvis show commands"` works without weakening camera activation, locking, or approval safety.
   - Added exact harmless aliases: `"knock panel"`, `"look panel"` (`lock`), and `"deactivate entity mode"` (`normal` — discovered by the new 234-case corpus).
2. **`src/voice-gate.ts`**
   - Added `"okay"`, `"ok"`, and optional `"ji"` wake address tolerance (`"okay jarvis"`, `"ok friday"`, `"Jarvis ji, open Notepad"`).
   - Lowered idle trigger multiplier slightly (`2.65` → `2.35`, floor `0.0018`) to catch quiet speech and soft consonants while retaining `onset >= 2` (40 ms) click rejection and 700 ms stationary fan adaptation.
   - Added 3-tier end-of-speech silence limits (`260 ms` short commands, `320 ms` medium multi-clause commands, `420 ms` long dictation; `180 ms` for barge-in interruption).
3. **`src/voice.ts`**
   - Bound `navigator.mediaDevices` `devicechange` listener while microphone capture is active (and removed it cleanly on `mute()` / `dispose()`), updating input lists dynamically and clearing stale `selectedInput` when disconnected.
   - Hidden-window wake continues to operate under `backgroundThrottling: false`.
4. **`backend/command_speech.py`**
   - Expanded Indian English ASR split/homophone repairs without touching dictation numbers or sensitive confirmations (`you toob`, `ji mail`, `chat gp t`, `vee ess code`, `calculater`/`kalkulator`/`calci`, `not pad`, `pawar point`, `spotyfy`, `file explora`, `google crome`, `watsapp`/`watts app`/`whats app`, `git hab`/`get hub`, and explicit-verb-scoped `linked in` / `chess com`).
   - Added `jarvish`, `jarviz`, and `fraiday` to wake-verb repair rules.
5. **`backend/server.py`**
   - Expanded `quick_command()` closed allowlist with Phase 06–09 workspace/personality phrases (`center panel`, `reset layout`, `sample part`, `next part`, `rotate left/right`, `reset model`, `start simulation`, `speak slower/faster`, `keep it short`, `explain in detail`, `switch to jarvis/friday`, `forget that`, `start over`, `clear conversation`) while leaving approvals and `camOn` exact-only.

## Safety Boundaries Preserved

- No aggressive fuzzy matching for approvals (`yes`, `confirm`), destructive actions (`close`, `quit`), or camera activation (`activate cam`).
- Silero VAD (`contains_speech`) still requires `max >= 0.70` and `>= 3` voiced 32 ms frames at `>= 0.50` after sub-85 Hz rumble removal.
- Whisper phantoms, repetition loops, and uncorroborated single-decoder destructive guesses remain blocked.
- Assistant self-echo suppression (`isSelfEcho`) remains active during playback and for 1,000 ms after speech ends while allowing explicit barge-in (`"Jarvis stop"`, `"Friday stop"`).

## Test Results (Synthetic & Text Corpus Only)

| Suite | Result | Notes |
| --- | --- | --- |
| `tests/speech-corpus.test.mjs` | **234 / 234** (`0` failures, `0` false positives, `20.65 ms`) | Text-level parsing across desk commands, negations, meta-questions, Indian English wake variants, stops, clock variants, self-echo, and number preservation |
| `tests/speech-regressions.test.mjs` | **4 / 4 PASS** (`0` diagnostic gaps remaining) | All 4 prior gaps resolved |
| `tests/desk.test.mjs` & `tests/voice-gate.test.mjs` | **100% PASS** (`15 / 15` combined in `134.89 ms`) | Steady fan noise, keyboard clicks, quiet speech, claps, echo |
| Python `tests.test_voice_filter` & `tests.test_intent` | **16 / 16 PASS** (`13.596 s`) | Includes synthetic Kokoro end-to-end recognition, silence/fan/tone rejection, and 136+ intent corpus |

## Honest Hardware Disclaimer

The `234/234` corpus score measures **deterministic text parsing**, and Python end-to-end voice checks use **Kokoro synthetic voices**. Real laptop microphone accuracy with the owner's natural Indian English accent, ceiling fan noise, room reverberation, and Bluetooth speaker echo still requires manual completion of `tests/owner-trials.html`.
