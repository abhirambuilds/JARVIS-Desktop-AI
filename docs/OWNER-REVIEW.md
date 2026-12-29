# JARVIS owner review

Windows sign-in can start the local listener in the tray. After sign-in, say **“Wake up Jarvis.”** If you deliberately quit the tray process, use [Start Hands-Free.cmd](../Start%20Hands-Free.cmd) once or sign in again. Allow Windows desktop microphone access. Enable camera access only for photos and hand control. The laptop must be awake and unlocked.

Use **Preview only** for the first round of desktop commands. Turn it off when testing real focus, editor typing, camera capture or a handoff. Use a blank document, a test recipient and a window without private information. Keep unrelated chats and unsaved work closed. The listener returns to standby after three idle minutes in normal mode. Say “Go to sleep” to return sooner.

## Quick acceptance run

| Check | Try it | Expected result |
| --- | --- | --- |
| Wake and interrupt | Say “Wake up Jarvis”, ask for a long explanation, then “Friday, stop”. Repeat with the names reversed. | Opening plays from standby. Speech stops and listening resumes. Record first text, first sound and any gaps. |
| Launch and focus | “Now, open Calculator and Notepad.” Then “Open Notepad”, “Minimize it”, “Bring it back”, “Write in Notepad”, “Meeting at five”, “Close it”. Repeat the window controls with Calculator and Word if installed. | The intended window changes. Text goes only to the editor. Handle Windows save prompts yourself. |
| Search and controls | “Electrical vehicles on Google”, “Search this on YouTube”, “Close YouTube, Friday”, “Full screen”, “Remove full screen”, “Show keyboard commands”. | The search contains only the topic. Fullscreen toggles JARVIS. Filter the actions by scroll, tab or select. |
| Draft without sending | “Draft a new email”, “Ana dot Lee at the rate example dot org”, “Subject is lab results”, “Message is please review the data”, “Read it back”, “Cancel”. Repeat and try “Yes, confirm” once the review is visible and the prompt finishes. | Verify ana.lee@example.org and all text before approval. Gmail opens a draft. Nothing sends automatically. Repeating approval cannot reopen it. |
| Conversation | Ask why the moon has phases, then “Make it shorter”, “Explain more simply”, “Repeat that”. | Check each answer refers to the last explanation. |
| Camera | “Take a photo of me”, then “Activate Halo Desk”, “Activate cam”, “Right hand” or “Left hand”, “Calibrate reach”. Sweep for four seconds. Open Workspace → Gesture practice. | Check Pictures/JARVIS. Practice opens Study notes. Try pinch, move, release, hand loss and two-hand resize. Say “Camera off” and verify the camera light turns off. |
| Model inspection | “Open model library”, “Next part”, “Show wireframe”, “Start turntable”, “Pause turntable”, “Fine layers”, “Strong infill”, “Preview print”, “Start simulation”, “Rotate left”, “Cancel print”. | Layer height becomes 0.12 mm and infill 40%. Rotating preserves progress. Printing stays virtual. |
| Current window | Focus a page with a known problem. Ask “What is the equation on my screen?” Then “Explain the second term”, “Repeat that”, “Refresh screen”, “Search this on ChatGPT”, “Cancel”, “Close note”. | A small always-on-top note displays and reads the local answer. Follow-ups reuse that snapshot until refreshed. Review contains text only. Closing restores the prior window. Verify every sign and unit. |

The expanded input catalogue contains 211 named actions and 471 matching phrases including aliases. The app in focus interprets keyboard shortcuts. Use a browser for duplicate tab, VS Code for editor commands, and Notepad or Office for Enter and deletion. Free-text typing is limited to Notepad, Word and WordPad. A protected or unavailable window can block capture. Use the deliberate selection workflow below if the model cannot read the active window.

## Phase 05 · Hands-free foundation

- [ ] Say “Background mode,” then “Jarvis, wake up.” The window comes to the foreground and plays the opening. Repeat with FRIDAY. After a normal Windows sign-in, check that only one tray listener is active.
- [ ] Let the mic listen for 20 seconds with your normal fan, keyboard and speaker noise. There should be no spontaneous hello or app launch.
- [ ] Try 20 commands in your normal speaking voice. Include “Show commands,” “Open WhatsApp,” “Open Calculator” and “Close Calculator.” Aim for at least 19 first-attempt matches with zero unintended actions.
- [ ] Ask both agents for today's date. Compare with the Windows clock. Interrupt a long response with “Jarvis, stop” and “Friday, stop.”
- [ ] Say “Activate Halo Desk.” The Entity appears with the camera off. Say “Activate cam,” “Hide preview,” “Show preview,” then “Camera off.” The webcam light turns off, and Halo Desk stays open. “Normal mode” returns to the Earth view.

## Phase 06 · Conversation and spoken approval

- [ ] Ask it to open Calculator in preview, then minimize it and bring it back. Check that “it” refers to Calculator. Start a separate conversation and verify the previous target has cleared.
- [ ] Say “Draft an email.” Use a fictional recipient and message. Ask JARVIS to read it back, then correct the message. The new card and readback should show exactly the new draft.
- [ ] With Preview only enabled, confirm the corrected card once. A second “Yes, confirm” has nothing to execute. In separate trials, try cancellation, an unrelated request, stop, and waiting for expiry before confirming.
- [ ] For a real handoff, start with a draft you control. Check every field before confirming. The final send stays in the mail app.

## Phases 07–10 · Feature review

| Phase | Owner trial | Acceptance check |
| --- | --- | --- |
| 07 | In Halo Desk, say “Activate cam,” choose your dominant hand and say “Calibrate reach.” Say “Show study panel.” Point and pinch to move it, then use both hands to resize it. Try “Snap right,” “Lock panel,” and the optional **Gesture practice** panel in the Workspace menu. | At least 9 of 10 intended drops land correctly. Live snap guides match 23% / 50% / 77% lanes and the 44% midline. Losing a tracked hand cancels and rolls back the move. A locked panel stays put. Both Study notes and Parts library stay accessible via tabs when open together. |
| 08 | Say “Train gestures.” Grant local storage consent and record all three labels in separate sessions. Hold out a later session recorded in a different position or lighting. | Compare held-out accuracy, 3×3 confusion matrix, false triggers per minute, single-frame prediction latency, and trigger delay (`≥420 ms` hold). A learned model must beat rules without increasing false triggers. Recording/editing/deleting data invalidates stale models. Restart to check encrypted persistence; delete all data and restart to confirm removal. |
| 09 | Say “Open model library,” “Next part,” “Rotate left,” “Preview print,” “Start simulation,” then “Cancel print.” Use **Reset / Fit** and import a supported local STL or OBJ (then test **Remove** on the imported part). | Units (`mm`/`cm`/`in`) and rotated bounds update. Material estimates display the closed-mesh caveat. Oversized/unsupported files are rejected before reading into memory. The print status says simulated, and cancellation stops virtual progress. |
| 10 | Highlight a line in a Windows app and press Ctrl + Shift + U. Or say “Study screen,” box one problem or diagram, click **Describe diagram** (`qwen3-vl:2b`), verify OCR text and uncertainty warnings, then ask a question. Include a repeated formula and a partly hidden equation. | The selected evidence matches the intended problem (`19/20` text targets + `1` text-free diagram in automated checks). Ambiguity flags uncertainty warnings and blocks asking until acknowledged. Crop, OCR, vision, and tutor stay strictly local. |

The gesture, model simulator, and screen workflows are implemented and verified with automated tests and local models (`qwen3:4b`, `qwen3-vl:2b`). Real microphone accuracy in Indian English, real webcam framing across lighting/days, and physical sign-in foregrounding still require owner testing using the offline standalone trial sheet [tests/owner-trials.html](../tests/owner-trials.html) (no network, no recording, no auto-pass, exports JSON locally).

For a failed trial, record the exact phrase or gesture, the heard text, active mode, expected result and actual result. Note background noise or lighting if relevant.


## New controls to test before approval

Use a disposable test window and start with **Guide mode** before trying gestures that affect Windows. Say **Act mode** only when you are ready to control the foreground app. You can turn the camera off by voice or leave a tool with Escape.

- [ ] **Mission Control** · Say “Start a study session.” Check the 25-minute timer, add a task, complete the next task and pause. Close and reopen Mission Control. Resume, cancel, then set a timer for ten seconds. Wait while listening. Check “System vitals” and “Response times” after several spoken questions.
- [ ] **Engineering utilities** · Ask both voices to convert 72 km/h to m/s and 2 kWh to joules. Expect 20 and 7,200,000 respectively. Ask for volts to feet and expect a unit mismatch.
- [ ] **Capsule** · Say “Capsule mode,” expand details and inspect Steps. In Privacy, add a unique test word, put it in another window title and try “Highlight Settings” on that window. Expect a block. Remove the rule and repeat on a harmless window. Say “Clear highlights.”
- [ ] **Local files** · In Capsule → Files pick a sample CSV or XLSX. Filter it, check the preview and, in Act mode, save a copy. Compare the original and copy. Say “Exit capsule.”
- [ ] **Camera controls** · Say “Activate Halo Desk,” then “Activate cam.” Hold three fingers to open the radial menu. Point and dwell on a sector. Hold a fist to pause, release, and hold again to resume. Check “Desk gestures,” “Camera off” and “Normal mode.”
- [ ] **Air canvas** · Pinch to draw. Use two fingers to erase. Try the laser, shape snapping, symmetry, undo and redo. “Save drawing” writes a PNG under Pictures/JARVIS in Act mode.
- [ ] **Air keyboard and Air calculator** · Dwell over keys. Check suggestions and backspace. Write a short test line in a blank Notepad window. Try brackets, division by zero and clear on the calculator.
- [ ] **Model gestures** · Pinch and move to orbit. Hold two pinches to pan, spread to zoom, rotate your hands for roll. Drop one hand, then both. The view should stay steady. Test Reset and the virtual print preview.
- [ ] **Physics sandbox and Air synth** · Attract and fling particles. Try a circle and a palm. In the synth, move vertically for pitch and horizontally for filter. Remove both hands and check that the sound stops.
- [ ] **Windows and media** · In Window gestures try palm swipes and open-hand spread. In Gesture macros try a V for play or pause. In Media gestures use a thumb or a circle to change volume. Check that these gestures do not control Windows after leaving the tool.
- [ ] **Air mouse and Presentation mode** · Use a harmless foreground app on your primary display. Point before a tap or drag. Move the physical mouse during a drag and check release. Use a blank PowerPoint slideshow to test navigation, laser and pen. Stop the slideshow and verify slide shortcuts no longer fire.

## Independent checks on this Windows laptop

The production build completed. All 129 JavaScript checks and 104 Python checks passed. The Windows OCR test matched 20 of 20 generated text crops. All 211 primary desktop phrases returned previews. Preview checks do not prove the shortcuts work in every application.

The follow-up integration test opened Mission Control, checked a local conversion, paused and resumed a study timer, checked off a task, restored the capsule window and located a generated Settings label. Synthesized commands opened the radial menu and each of its 11 tools before returning to the workspace and releasing the simulated camera. In one repeat of the local voice test, text appeared at 1,415 ms and speech began at 2,836 ms. These timings vary by request and model state.

| Desktop test | Observation |
| --- | --- |
| Start and standby | Cold hidden tray startup, wake animation, visible hands-free startup, microphone mute and secondary launch passed with simulated devices. |
| Voice and model | Both agents, local date, quiet wake, negative wake, named interruptions and return to listening passed. A warm local question took 1,657 ms to text and 2,687 ms to first audio. One simulated WhatsApp result took 486 ms to text and 516 ms to audio. These are individual measurements from detected speech end. |
| Actions and approval | Fullscreen, two apps in one request, trailing agent names, cross-site search, Notepad follow-ups, literal dictation, fake photo, modified draft, cancellation and duplicate approval passed in the desktop harness. No real email, prompt, photo or desktop action was sent by these tests. |
| Gestures and model desk | A simulated camera exercised practice, no-hand calibration feedback and camera release. Tests covered tracking loss, two-hand swaps and held-out classifier evaluation. The primary hand starts a grab so a second pinch on an unrelated panel cannot acquire it. The workspace test checked trainer consent removal, model preview and virtual print cancellation. |
| Screen assistance | Local qwen3-vl:2b identified both labels on a generated diagram. The live note answered a follow-up, repeated the answer aloud, accepted a named interruption, opened a review card and restored listening and the prior window size. Local qwen3:4b identified the missing voltage for a selected resistor problem. |

Owner checks remain for personal speech and acoustic echo, sustained speech gaps, physical sign-in, focus after real app launches, actual camera framing and calibration, gesture accuracy, and real-world screen contents. Local image interpretation can take longer than ordinary voice answers. Check signs, units and numbers independently before relying on them.
