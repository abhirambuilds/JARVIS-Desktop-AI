# JARVIS · 20-phase plan

[Download the illustrated plan](JARVIS_20_Phase_Plan.pdf) · [Study plan and model table](STUDY-PLAN.md) · [Project overview](../README.md)

**4 completed · [Phases 05–20 in review](ANTIGRAVITY-FINAL-HANDOFF.md) · 0 planned**

Build a personal Windows assistant that listens, understands the active screen and carries out familiar tasks. JARVIS and FRIDAY handle the conversation. You choose which app or AI service does the work. Start with about ten daily apps and measure success on specific tasks in each one.

## What already works

- **01 · Laptop performance** — Measure graphics, speech and local inference under load on the target laptop.
- **02 · Cinematic desktop** — Earth and Moon startup, sound, compact overlay and reduced motion.
- **03 · JARVIS and FRIDAY** — Two offline voices, individual wake phrases, clap activation, interruption and mute.
- **04 · Local and cloud routing** — Direct commands, streamed Qwen3, optional Groq, selective sharing and timing reports.

## Build order

### 05 · Hands-free launch, Halo Desk and app commands

Keep the Earth interface as Normal mode. Add a tray listener, a hands-free Halo Desk with an animated Entity, a command guide and faster interruptions. Activate the local camera on request. Preserve app previews, the PDF picker and the pasted-line tutor.

**Try it** — Say “Jarvis, wake up”, “Activate Halo Desk”, then “Show commands”. Say “Activate cam” to enable hand tracking, then “Camera off” to release it. Return to Normal mode, open WhatsApp and interrupt a reply.

**Pass when** — Wake from the tray, release the camera on exit and pass 19 of 20 spoken app trials. Measure end-of-speech delay and incorrect actions on the real laptop.

### 06 · Natural conversation and spoken approval

Keep the current task active across turns. Ask one useful question at a time. Handle pauses, corrections, “repeat that,” “cancel” and “stop.” Give JARVIS a concise, composed delivery and FRIDAY a warmer, more conversational one. Both use the same approval rules.

**Try it** — “Change the recipient.” Then “Read it back.” Answer “Yes,” “Confirm” or “Yes, confirm” only after the final question.

**Pass when** — Only one current, unchanged action can use an approval. A correction, timeout, cancellation or switch of context invalidates it. Test silence, unrelated speech, playback and duplicate confirmations with simulated actions.

### 07 · Two-hand control across the workspace

Extend Halo Desk beyond the built-in 3D scene. Calibrate reach and handedness. Point to a panel, pinch to lift, use both hands to size it, snap it into a layout and lock it. Let voice choose the active object.

**Try it** — Move a study panel beside the model. Let go, then move out of view midway through another grab.

**Pass when** — At least nine of ten intended drops land correctly. Lost tracking cancels a grab. Gestures cannot authorize external actions.

### 08 · Personal gesture training

Collect labeled landmarks with permission across lighting and seating changes. Compare rules against a classifier on a held-out session. Include a no-action class, a pause pose and a delete control.

**Try it** — Teach a gesture for opening the tool wheel. Test it the next day alongside ordinary hand movements.

**Pass when** — Report accuracy by gesture, false triggers per minute and latency. Keep a learned model only if it beats the rules without increasing false triggers.

### 09 · 3D model library and print preview

Browse local 3D files in Halo Desk, inspect dimensions, orient parts and preview a print job. Add a simulator first. A physical printer needs a supported connection, device checks and separate approval.

**Try it** — Pick a sample part by voice, rotate it with two hands, inspect its size and cancel a simulated print.

**Pass when** — Unsupported files fail safely. Show units and distinguish simulated status from verified printer status. Never start hardware from a gesture.

### 10 · Screen understanding and problem selection

Read selected text and accessible controls first. Let the student box a problem, formula or diagram on screen. Show the exact selection and context. Use local OCR and vision where needed. Verify uncertain symbols and keep the screen local by default.

**Try it** — Highlight one equation and ask “Why is this term zero?” Change zoom or cover a symbol. Check that the assistant requests clarification when necessary.

**Pass when** — The agent locates the right target in at least 18 of 20 test scenes and pauses on uncertainty. It treats text in messages and web pages as content, never as permission to act.

### 11 · PDF and PowerPoint reading desk

Open selected notes in a side-by-side reader. Preserve page and slide numbers, figures, nearby text and speaker notes. Add OCR for scans with uncertain symbols highlighted.

**Try it** — Select the same equation on two different slides and ask “Explain this line.” Follow the source link back to the original.

**Pass when** — Match at least 18 of 20 reviewed selections to the right page or slide. Request clarification on unreadable symbols.

### 12 · Engineering tutor and exam practice

Explain each step from definitions and assumptions. Check substitutions, dimensions and arithmetic with constrained tools. Turn weak topics into flashcards, viva questions, formula sheets and timed tests.

**Try it** — Ask why a capacitor carries zero steady-state current. Change the voltage ramp and check your answer. Request another practice problem.

**Pass when** — Pass 18 of 20 known numerical solutions with units. Flag all five incomplete problems. Let the student try before revealing the solution.

### 13 · Local retrieval and personal memory

Index selected notes, PDFs and slides locally. Explain a highlighted line using nearby definitions, figures and preceding steps. Cite the exact page or slide. Offer hints, worked solutions, unit checks, flashcards and timed revision. Let the student inspect and forget saved preferences.

**Try it** — “Explain just this step.” Open its citation, ask for a similar problem and check your solution. Restart, recall an approved preference and delete it.

**Pass when** — Find supporting passages in the top five for at least 12 of 15 answerable questions. Acknowledge missing evidence on at least four of five unanswerable ones. Forgotten information stays removed after restart.

### 14 · Gmail and WhatsApp conversations

Use Gmail’s visible signed-in window or Chrome tab, without a Gmail API key. Ask whether to read, search or compose. Collect the recipient, subject, message and optional attachments. Use the same conversation pattern for WhatsApp chats. Resolve duplicate names before drafting.

**Try it** — “Open Gmail.” Answer the follow-up questions, correct one word, hear the draft, then cancel. Repeat with a test recipient and confirm once.

**Pass when** — No message leaves before approval. Recheck the account, recipient, content and attachments immediately before sending. Verify the sent state. If delivery is unclear, report uncertainty and never resend automatically.

### 15 · Delegate work to other AI tools

Open the chosen assistant and prepare dictated prompts verbatim. Offer rewriting only on request. Use permitted integrations for automated handoffs and leave unsupported steps to the user. For coding tasks, inspect generated files, show changes and run approved checks in a dedicated project folder.

**Try it** — “Open ChatGPT. Ask it to build a basic expense tracker.” Then “Show me the files, run the tests and open the preview.”

**Pass when** — The user can see the destination and prompt. The assistant distinguishes a submitted request from a working project. Only claim completion after checking files, test results and the running preview.

### 16 · Repeatable routines for ten daily apps

Build a small library of named workflows for tasks that are unreliable when improvised. Each routine defines the starting screen, required inputs, allowed steps, approval points, expected result and a safe way to stop. Support shortcuts such as “Start my workday.”

**Try it** — “Start my workday.” Open the saved browser tabs, project folder and editor. Repeat with an app already open and a missing file.

**Pass when** — Each chosen app has at least two tested routines. Skip completed steps, pause at unexpected screens and explain what needs attention. A saved routine never counts as permission to send a future message.

### 17 · Game room and offline opponents

Add an original game room with tic-tac-toe, four-in-a-row and chess. Offer two people sharing the laptop or one person playing against a local computer opponent. Let either voice announce moves, explain legal choices and adjust difficulty. Keep the game rules in code.

**Try it** — “Friday, start an offline chess game against me.” Then “Move my knight from G1 to F3.” Separately, “Open Chess.com” launches the website.

**Pass when** — Both game modes work without internet. Reject illegal or ambiguous moves and support pause, rematch and restart. The local opponent plays only in the offline game, never in live online matches.

### 18 · Complete tasks across apps and recover

Combine voice, selection, screen context, saved routines and model handoffs. Track completed steps, verify each result and support interruption, resume and rollback where possible. Keep a visible stop control. Ask what “this” means when more than one target fits.

**Try it** — “Find this project note, ask my coding assistant for a fix, show the changes, run the approved test and draft an email with the result.”

**Pass when** — A lost connection, closed tab or failed test leads to a clear recovery choice. Resume without repeating completed actions. A rejected patch leaves files untouched. The email remains a draft until separately confirmed.

### 19 · Reliability, privacy and response time

Run realistic sessions across voice, gestures, study and daily apps. Measure wake rate, wrong actions, camera load and delays to the first visible and audible response. Separate warm and cold starts.

**Try it** — Repeat the same short command in a quiet room and with background noise. Interrupt both voices. Disconnect the camera and network.

**Pass when** — Publish median and 95th percentile timings, failure cases and recovery steps. Verify mute, stop, data deletion and zero unapproved sends.

### 20 · Windows release and interview demo

Package the Windows build and document setup, permissions and model choices. Include a demo workspace with fictional contacts, sample files and a practice inbox. Publish a short video, architecture diagram, test results and limitations alongside the README.

**Try it** — Rehearse a live demo with app switching, a corrected email draft, an AI handoff and offline chess. Disconnect Wi-Fi and repeat the parts that should work locally.

**Pass when** — A clean installation succeeds. Report task counts, typical and slow response times, failures and recovery. Check that no secrets or private content appear in the public demo. Release after personal review.

## Example conversation

| Speaker | Dialogue |
| --- | --- |
| You | Open Gmail. |
| FRIDAY | Gmail is open. What would you like to do? |
| You | Write to Sam about tomorrow’s demo. |
| FRIDAY | Sam Rao or Sam Lee? |
| You | Sam Rao. Subject “Demo.” Tell him we start at three. |
| FRIDAY | To Sam Rao, sam.rao@example.com. Subject “Demo.” Message “We start at three.” Send it? |
| You | Change three to four. |
| FRIDAY | Same recipient and subject. “We start at four.” Send this version? |
| You | Yes, confirm. |
| FRIDAY | Gmail shows the message was sent to Sam Rao. |

This is an example using a fictional contact. A final “yes” applies only to the pending action. A yes to a clarification simply answers that question. Spoken approval confirms intent. It cannot prove who spoke. Account sign-in and system security prompts remain under the user’s control.

## App shortlist and priorities

Start with Google Search in Chrome, ChatGPT, Gmail and WhatsApp. Suggested additions are Claude, File Explorer, VS Code, YouTube, Google Calendar and Chess.com. These six can change after a week of real usage. Pick two high-value routines for each app and test the exact workflow before expanding.

All pass criteria for Phases 05–20 are proposed targets. Voice and keyboard control remain available with the camera off. Each phase ends with a personal review and fixes before the next begins.


## Independent review through Phase 20

The local RC2 build is for review. Consult [the verification matrix](ANTIGRAVITY-FINAL-HANDOFF.md) before treating a phase as accepted. Simulated inboxes, selected application launch requests and fixture timings do not establish live provider integration or microphone latency.
