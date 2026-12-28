# Phase 05 · Speech Regressions Report

> Codex added alternate lock, camera-off and command-list phrases after this report. Wake-prefix removal stays in the voice controller.

Targeted parser regression testing of [desk-commands.ts](../src/desk-commands.ts) through the exact `normalizeSpeech()` → `deskAction()` pipeline used in `src/voice.ts`, checked against `docs/ROADMAP.md`. No application source files were edited.

## Files Created
- [speech-regressions.test.mjs](../tests/speech-regressions.test.mjs)
- [GEMINI-SPEECH-REGRESSIONS.md](GEMINI-SPEECH-REGRESSIONS.md)

## Test Result
Command: `node --test tests/speech-regressions.test.mjs` (run alongside the other 3 JS regression suites)

- **4 / 4 PASS** (`0` false triggers across 24 mention/near-miss sentences, `100%` self-consistency across all aliases in `deskCommands`, all 28 targeted mistake/wrapper phrases for `"show commands"`, `"lock panel"`, `"camera off"`, and `"show preview"` matched).

## False Triggers Found
- **None** in the 24 tested sentences (e.g., `"don't show commands"`, `"never lock panel"`, `"I left my camera off in the meeting"`, `"is the camera off right now"`, `"how do I turn camera off"`, `"my friend said camera off yesterday"`, `"spin model"`, `"next model"` all returned `undefined`).

## Missed Commands & Gaps Found (For Codex Review)
The diagnostic test flagged **13** realistic missed phrases / caller-contract sensitivities (all returned `undefined` instead of the expected key):

| Input | Pipeline | Expected | Actual |
| --- | --- | --- | --- |
| `"Show Commands"` | raw (unnormalized) | `guide` | `undefined` (relies on caller calling `normalizeSpeech` first) |
| `"log panel"` | normalized | `lock` | `undefined` |
| `"knock panel"` | normalized | `lock` | `undefined` |
| `"look panel"` | normalized | `lock` | `undefined` |
| `"lock the panel"` | normalized | `lock` | `undefined` |
| `"unlock the panel"` | normalized | `unlock` | `undefined` |
| `"camra off"` | normalized | `camOff` | `undefined` |
| `"camera of"` | normalized | `camOff` | `undefined` |
| `"turn camera off"` | normalized | `camOff` | `undefined` |
| `"turn the camera off"` | normalized | `camOff` | `undefined` |
| `"switch camera off"` | normalized | `camOff` | `undefined` |
| `"what are my commands"` | normalized | `guide` | `undefined` |
| `"jarvis show commands"` | normalized | `guide` | `undefined` (relies on caller stripping wake prefix via `address()` first) |

## Recommended Review Items (Not Patched Here)
- Adding `"lock the panel"`, `"unlock the panel"`, `"turn camera off"`, `"turn the camera off"`, `"switch camera off"`, `"what are my commands"`, and conservative sound-alikes `"camera of"` / `"camra off"` to `deskCommands` (or routing them through the existing backend parser) would reduce repeat attempts.
- Leave `"log panel"`, `"knock panel"`, and `"look panel"` gated carefully if added, since they are real English words.
- No live microphone recording was used; real room accuracy and Indian English pronunciation for `lock`/`camera off` still need laptop mic testing.
