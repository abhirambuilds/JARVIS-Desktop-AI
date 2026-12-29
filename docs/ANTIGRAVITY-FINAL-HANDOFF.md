# JARVIS · Independent review through Phase 20

**Decision** — Ready for supervised testing. The unsigned Windows build remains local. Acceptance is open. This record supersedes earlier completion claims in the phase reports. The progress ledger keeps the original commits and test descriptions for traceability. A passing fixture covers only that case.

## What changed and how to check it

| Phase | Follow-up | Review on your laptop | Remaining gap |
| --- | --- | --- | --- |
| 11 · Reader | `84a6cd4` | Open both demo files, select text and change page. Check the previous answer clears. | Complex slides, scans and gesture targeting need real examples. |
| 12 · Tutor | `795daa2` | Ask for the ramp current in the demo. Expect 10 mA. Omit the interval and expect a clarification. | Raw local Qwen did not establish the 18/20 target. Interrupted evaluation produced no complete new score. The formula checker uses a known development bank. |
| 13 · Memory | `31b1e7e` | Index one course, search, open a citation, switch courses and verify isolation. Try a session preference in private mode and delete the index before reopening. | Search is limited to indexed content. Sources must be open to jump. Complex comparisons, moved-file recovery and full at-rest index protection remain open. |
| 14 · Messaging | `c9a5332` | Use a fictional address. Check all copy recipients and the body. Cancel. Verify that no handoff runs. | The shipped path opens a browser draft. Automatic account, group, attachment and delivery verification are unavailable. Do not rely on fake inbox results for real delivery. |
| 15 · Delegation | `eb8017d` | Prepare a harmless prompt and cancel first. Approval replaces the clipboard. Verify the destination before manually pasting. | External response collection, attachment transfer and an interactive patch workbench remain incomplete. Workspace and expense tests use isolated fixtures. |
| 16 · Routines | `99d56d0` | Enter a new query and inspect the result. Try a date or folder. Check favorites after reopening. | Browser requests use your default browser. Some cards only open an app or list manual steps. Live result selection, inbox searches and conflict detection need more work. |
| 17 · Games | `d10fb8c` | Open offline chess and try “knight from G1 to F3”. Try pause, undo, the other games and shared device mode. | Live microphone testing, dwell control and restoring complete match history remain open. |
| 18 · Recovery | `98ee4c5` | Start a preset, pause and stop it. Check windows already launched. | Launch acknowledgement does not prove the requested screen is visible. Recovery is in memory. Full coding, revision and search-to-share journeys remain fixtures. |
| 19 · Reliability | `6ea1667` | Compare Mission Control text and audio timings with both voices. Try “Jarvis stop” and “Friday stop” and check silence. | No measured live 2–3 s guarantee. Long-duration device and sign-in trials remain open. |
| 20 · Windows | [RC2 instructions](PHASE-20.md) | Check the package, run Show demo.cmd and open the full app separately. | Clean-account installation, upgrades, a full interview rehearsal and recording, redistribution review and signing remain pending. |

## Evidence from this review

- The production build passed. Vite warned about large bundles. The desktop test logs also report a deprecated Three.js clock.
- Node passed 154 tests. Python passed 122. Dependency checks and 20 of 20 synthetic OCR scenes passed.
- The two retrieval modes each found all 15 expected sources and rejected all five missing-evidence questions on the included fixture. The 130 routine utterances measure parsing. They do not represent 130 live actions.
- The real local vision model identified INPUT and OUTPUT on a generated diagram. The floating note, follow-up, repeat, interruption, ChatGPT review cancellation and restored listening passed. Audio input was simulated.
- Electron opened generated PDFs and slides, switched pages, toggled private mode, checked invalid email and phone inputs, ran a dry run, moved a chess piece, and returned from Capsule.
- A fresh Python environment was installed on the development laptop. Electron opened the synthetic PDF, PPTX and chessboard from a separate directory with spaces and Unicode. All listed files matched the local checksums. This reused installed speech assets and the same Windows account.
- The mission test passed the study timer, tasks, Capsule, screen label and all 13 simulated camera tool switches. The app's content security policy blocked a MediaPipe logging request. Keep this restriction in place.
- No live message, provider submission, public binary or installer was published by these checks.

## Recheck

From the checkout, run the following in PowerShell with the development environment installed. Use the separate release instructions above for packaging.

```powershell
$env:PYTHONPATH = 'backend'
$env:PYTHONUTF8 = '1'
$python = Join-Path $env:LOCALAPPDATA 'Jarvis\phase01\venv\Scripts\python.exe'
npm.cmd test
& $python -m unittest discover -s tests
& $python -m pip check
& ./tests/ocr-scenes.ps1
npm.cmd run build
$env:JARVIS_READER_ONLY = '1'
npm.cmd run smoke
Remove-Item Env:JARVIS_READER_ONLY
$env:JARVIS_STUDY_ONLY = '1'
$env:JARVIS_TEST_VISION = '1'
npm.cmd run smoke
Remove-Item Env:JARVIS_STUDY_ONLY,Env:JARVIS_TEST_VISION
$env:JARVIS_MISSION_ONLY = '1'
npm.cmd run smoke
Remove-Item Env:JARVIS_MISSION_ONLY
```

Use [the owner trials](../tests/owner-trials.html) for real microphone and camera measurements. For rollback, quit from the tray, disable any sign-in entry pointing at the candidate and open the previous installation. Keep personal data in place. Back up the protected preference file before testing earlier builds that expected plain JSON. Source changes can be reverted individually with `git revert` after reviewing dependencies.
