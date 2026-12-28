# JARVIS owner review

Run [Start Hands-Free.cmd](../Start%20Hands-Free.cmd) on Windows. Start with **Preview only** enabled when testing app commands and drafts. To test wake from the tray, the camera, and actual app launches, turn off preview when needed.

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
| 07 | In Halo Desk, say “Activate cam,” choose your dominant hand and say “Calibrate reach.” Say “Show study panel.” Point and pinch to move it, then use both hands to resize it. Try “Snap right” and “Lock panel.” | At least 9 of 10 intended drops land correctly. Losing a tracked hand during a two-hand grab rolls back the move. A locked panel stays put. |
| 08 | Say “Train gestures.” Grant local storage consent and record all three labels in separate sessions. Hold out a later session recorded in a different position or lighting. | Compare held-out accuracy, false triggers per minute and trigger delay. A learned model must beat the rules without increasing false triggers. Restart to check persistence. Delete data and restart to confirm removal. |
| 09 | Say “Open model library,” “Next part,” “Rotate left,” “Preview print,” “Start simulation,” then “Cancel print.” Import a supported local STL or OBJ. | Units and rotated bounds update. Unsupported files are rejected. The print status says simulated, and cancellation stops the virtual progress. |
| 10 | Highlight a line in a Windows app and press Ctrl + Shift + U. Or say “Study screen,” box one problem, verify the OCR text, then ask a question. Include a repeated formula and a partly hidden equation. | The selected evidence matches the intended problem. Ambiguity calls for clarification. Crop, text and tutor stay local. Record target selection and answer separately. |

The gesture and screen workflows are implemented and available for testing. Real webcam accuracy, personalized gestures across days and the roadmap's automatic screen target benchmark still need validation. Screen study currently reads selected text or a manually drawn crop. For a diagram, add a description before asking the tutor.

For a failed trial, record the exact phrase or gesture, the heard text, active mode, expected result and actual result. Note background noise or lighting if relevant.


## Independent automated checks

- The Windows app smoke tests exercised cold start, tray wake, opening animation, both voices, correct local date, camera transitions and interruption using generated voice and simulated devices.
- The spoken approval smoke exercised an invalid correction, a corrected draft, a single simulated handoff, duplicate confirmation and cancel. Unit regressions checked expiry, draft replacement and concurrent confirmation.
- The Halo test measured 476 ms from detected speech end to a previewed app result, 517 ms to the start of speech, and 476 ms to stop a reply on one run. A separate local answer took 2.75 seconds to show text and 4.02 seconds to begin speaking. Real-room timings vary with speech recognition, model warm-up and system load.
- Gesture tests exercise synthetic tracking, held-out classification, and a hand-order swap. The [gesture evaluation](GEMINI-GESTURE-EVALUATION.md) includes the personal webcam trial.
- A desktop smoke test opened the trainer and simulator by voice, cancelled a simulated print, boxed a synthetic screen and verified the local tutor asked for the missing voltage. Windows OCR also read all 20 generated text crops exactly. The [screen study evaluation](GEMINI-STUDY-EVALUATION.md) scores selection and explanation separately on 20 different cases. Those cases are an acceptance fixture set.
