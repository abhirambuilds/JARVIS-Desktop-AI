# JARVIS · Independent review of prompts 001–200

**Decision — suitable for owner testing. Full acceptance is still open.**

The changes in fd01886, 42e21e8 and 9c53746 were integrated on top of 3830ed8, including the newer language and Showcase work. See [the companion review of prompts 201–300](INDEPENDENT-REVIEW-201-300.md). The scope here is prompts 001–200 plus regression checks where the next batch touches them. The two original handoffs are [Upgrade](UPGRADE-FINAL.md) and [Studios](FEATURES-101-200-HANDOFF.md). The counts in those handoffs include isolated algorithms, sample interfaces and device contracts. A tab rendering successfully establishes only that the tab loaded.

## What was exercised

- Production build with type checking. 221 JavaScript tests and 158 Python tests passed, dependency check clean. Windows OCR matched 20/20 generated scenes. Retrieval fixtures passed for 15 answerable and five unanswerable questions in each search mode.
- The desktop test switched through 11 studio tabs, entered attendance and circuit inputs, imported a citation, compared local File fixtures, played a generated 10-second WAV with two WebVTT cues and requested an explanation from the local model. The reply described the capacitor in the current cue and excluded the later induction topic. These are controlled fixtures. No personal files were used.
- Synthetic voice runs used preview actions. In one combined run the clock, Calculator and search began speaking after 1099, 978 and 1006 ms. The moon question took 5083 ms to text and 5885 ms to speech. Two other runs yielded 2478 and 5510 ms to speech. Performance varies with machine load. This small sample cannot establish a percentile or everyday recognition rate.
- The Halo test switched by voice through all 13 tools using a simulated camera. The first run missed a repeated “Air canvas” transcript. The rerun passed after a narrow fix for repeated tool names.
- Screen Study ran with local vision enabled. The model identified the INPUT → OUTPUT arrow. The floating note displayed the two labels, handled a follow-up and passed repeat, interruption and restoration checks.
- Voice and approval desktop tests passed, including a quoted confirmation that kept the review card open and a spoken correction followed by one simulated handoff. No messages were sent.
- The local language probe reported English speech input, speech output and OCR available. It reported all three as missing for Telugu and Tamil on this installation. Text-based approval tests do not establish spoken recognition.
- The unsigned local Windows package for 42e21e8 passed 196 file checks before and after its own demo. It opened the bundled PDF, PowerPoint and chess screen. This machine already has the runtime and model assets.
- A shared Electron test profile previously allowed a second launch to exit successfully without running its checks. Such a collision now returns a failure. Use separate temporary profiles and require the test completion message.

## What the results cover

| Prompts | Evidence and open work |
|---|---|
| 001–010 | Timing instrumentation produces real measurements. A long cold and warm benchmark with the owner's voice remains open. |
| 011–020 | Added regressions for C++, x+y, word substitution, duplicate decoding and dictation. Drafts skip the command shortcut. Silent rooms, music, far-field speech and both wake words need microphone trials. |
| 021–030 | Synthetic speech, interruption and wake checks ran. Verify long answers over speakers and live interruption without echo. |
| 031–040 | Compound actions, unsupported targets and repeated searches have tests. Preview results cannot establish focus and permissions in every installed app. |
| 041–050 | The approval path preserves the original script before deciding. Test mock handoff and replay rejection. External account delivery was excluded. |
| 051–060 | Tested studio bounds and state transfer between tabs. Camera tests use test input. Real hands, multiple monitors and arbitrary GLB files remain separate checks. |
| 061–070 | Generated OCR and selection fixtures exercise the local pipeline. Verify dense equations, real scans and ambiguous labels before relying on them. |
| 071–080 | Local routing and retrieval fixtures ran. Verify citations on personal notes and moved files. |
| 081–090 | Local validation and preview tests ran. Live provider credentials and destructive actions were excluded. |
| 091–100 | Unsigned release package and demo verified here. Clean installation, long soak and sign-in after a real reboot remain open. |
| 101–110 | Real media replaces sample timing and captions. Smart speed changes playback rate. Pause and explain sends the last 45 seconds of available captions to the offline tutor. A transcript is required. Automatic slide detection remains unconnected. |
| 111–120 | First valid bibliography import replaces sample references, sample claims and evidence. Automatic DOI lookups and evidence validation still require integration. |
| 121–130 | Fixed probe endpoints, RC comparison scales and the 2% settling time. The spectrum and experiment import helpers still need controls. |
| 131–140 | Fixed round-robin ordering, invalid jobs and idle-time loops. Boolean verification and some exercises are still helper-level work. |
| 141–150 | Local UTF-8 preview, exact duplicate checks and relative folder comparison operate on selected files. Scans are cancellable and read-only. Limits are 5,000 files and 256 MiB per folder. Files over 16 MiB pause comparison. Rename remains a preview. Explorer overlays, archive previews and line-by-line diffs are open. |
| 151–160 | Spatial exercises are partial. Sketch conversion, guided tours and actual walkthrough recording need end-to-end controls. |
| 161–170 | Device examples do not establish that a phone is paired. Real transfers and remote commands need device testing and wiring. |
| 171–180 | Fixed recurring event identity and day calculations. Attendance now updates the dashboard. Calendar import and campus routes need owner-facing integration. |
| 181–190 | The portfolio now distinguishes a selected file from a verified achievement. Rehearsal duration is editable. Teleprompter alignment and recording remain open. |
| 191–200 | The dashboard uses session measurements, entered dates and explicit exit codes from pasted logs. An unknown result stays unknown. Background feeds, rule triggering and continuous file monitoring remain open. |

A static check also found 26 exported functions or classes across the ten original studio engines with only a declaration in the application TypeScript source. This count identifies review leads. Several may have alternative implementations. For example, duplicate scanning uses a new byte check directly, while the earlier hash-only helper has no caller.

## Owner test route

1. Quit any older tray instance. Open the review build, wait through startup and try both assistants. Leave the room silent for one minute. Say “Show commands”, then “Jarvis, stop” and “Friday, stop” during separate long replies.
2. Use Calculator and an empty Notepad. Try opening both, minimizing, restoring and closing. Check that listening resumes while another app has focus.
3. Start a dummy draft. Try a quoted confirmation, a mixed-language refusal and a correction. Cancel before handoff. A changed draft must require a fresh review.
4. In Studios, enter 6/10 attendance with an 80% target. Check that Automation reflects it. Paste a log containing only 100%, then add a new line containing exit code 1. Expect unknown followed by failed.
5. Import a lecture and matching captions, pause mid-cue, ask for an explanation and resume. Switch tabs and return. Confirm that no earlier command repeats. Closing Studios ends the session.
6. In Tools, pick two disposable folders with a duplicate, an edit and a rename. Compare the paths and export the summary. In Halo, try calibration and a camera tool. In Study, ask about one line in a diagram, then interrupt a follow-up.
7. Repeat commands in the languages you personally use and record misheard words and the displayed timings. The Showcase tab is a demonstration. Its defaults cannot certify installed language packs or complete screen control.

Report failures with the spoken words, recognized words, app in focus, agent and visible timing. Keep credentials, personal messages and private screenshots out of reports.
