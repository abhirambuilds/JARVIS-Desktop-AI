# JARVIS · 15-phase plan

[Download the illustrated plan](JARVIS_15_Phase_Plan.pdf) · [Study plan and model table](STUDY-PLAN.md) · [Project overview](../README.md)

**4 completed · [Phase 05 in review](PHASE-05.md) · 10 planned**

Build a personal Windows assistant that listens, understands the active screen and carries out familiar tasks. JARVIS and FRIDAY handle the conversation. You choose which app or AI service does the work. Start with about ten daily apps and measure success on specific tasks in each one.

## What already works

- **01 · Laptop performance** — Measure graphics, speech and local inference under load on the target laptop.
- **02 · Cinematic desktop** — Earth and Moon startup, sound, compact overlay and reduced motion.
- **03 · JARVIS and FRIDAY** — Two offline voices, individual wake phrases, clap activation, interruption and mute.
- **04 · Local and cloud routing** — Direct commands, streamed Qwen3, optional Groq, selective sharing and timing reports.

## Build order

### 05 · Open apps and search by voice

Launch approved apps, focus existing native windows and open sites and searches in Chrome. “Open study material” brings up a local PDF or PowerPoint picker. In Routing, choose “Study a line” to ask about a pasted excerpt locally. Preview commands before trying them live.

**Try it** — “Open ChatGPT.” Then “Open Google and search for beginner React projects.” Then “Open Chess.com.”

**Pass when** — The correct app, tab or search opens in at least 19 of 20 trials. Ambiguous names trigger a question. Unknown commands never run as shell code.

### 06 · Natural conversation and spoken approval

Keep the current task active across turns. Ask one useful question at a time. Handle pauses, corrections, “repeat that,” “cancel” and “stop.” Give JARVIS a concise, composed delivery and FRIDAY a warmer, more conversational one. Both use the same approval rules.

**Try it** — “Change the recipient.” Then “Read it back.” Answer “Yes,” “Confirm” or “Yes, confirm” only after the final question.

**Pass when** — Only one current, unchanged action can use an approval. A correction, timeout, cancellation or switch of context invalidates it. Test silence, unrelated speech, playback and duplicate confirmations with simulated actions.

### 07 · Screen understanding and problem selection

Read selected text and accessible controls first. Let the student box a problem, formula or diagram on screen. Show the exact selection and context. Use local OCR and vision where needed. Verify uncertain symbols and keep the screen local by default.

**Try it** — Highlight one equation and ask “Why is this term zero?” Change zoom or cover a symbol. Check that the assistant requests clarification when necessary.

**Pass when** — The agent locates the right target in at least 18 of 20 test scenes and pauses on uncertainty. It treats text in messages and web pages as content, never as permission to act.

### 08 · Gmail and WhatsApp conversations

Use Gmail’s visible signed-in window or Chrome tab, without a Gmail API key. Ask whether to read, search or compose. Collect the recipient, subject, message and optional attachments. Use the same conversation pattern for WhatsApp chats. Resolve duplicate names before drafting.

**Try it** — “Open Gmail.” Answer the follow-up questions, correct one word, hear the draft, then cancel. Repeat with a test recipient and confirm once.

**Pass when** — No message leaves before approval. Recheck the account, recipient, content and attachments immediately before sending. Verify the sent state. If delivery is unclear, report uncertainty and never resend automatically.

### 09 · Delegate work to other AI tools

Open the chosen assistant and prepare dictated prompts verbatim. Offer rewriting only on request. Use permitted integrations for automated handoffs and leave unsupported steps to the user. For coding tasks, inspect generated files, show changes and run approved checks in a dedicated project folder.

**Try it** — “Open ChatGPT. Ask it to build a basic expense tracker.” Then “Show me the files, run the tests and open the preview.”

**Pass when** — The user can see the destination and prompt. The assistant distinguishes a submitted request from a working project. Only claim completion after checking files, test results and the running preview.

### 10 · Repeatable routines for ten daily apps

Build a small library of named workflows for tasks that are unreliable when improvised. Each routine defines the starting screen, required inputs, allowed steps, approval points, expected result and a safe way to stop. Support shortcuts such as “Start my workday.”

**Try it** — “Start my workday.” Open the saved browser tabs, project folder and editor. Repeat with an app already open and a missing file.

**Pass when** — Each chosen app has at least two tested routines. Skip completed steps, pause at unexpected screens and explain what needs attention. A saved routine never counts as permission to send a future message.

### 11 · Engineering study, exam practice and memory

Index selected notes, PDFs and slides locally. Explain a highlighted line using nearby definitions, figures and preceding steps. Cite the exact page or slide. Offer hints, worked solutions, unit checks, flashcards and timed revision. Let the student inspect and forget saved preferences.

**Try it** — “Explain just this step.” Open its citation, ask for a similar problem and check your solution. Restart, recall an approved preference and delete it.

**Pass when** — Find supporting passages in the top five for at least 12 of 15 answerable questions. Acknowledge missing evidence on at least four of five unanswerable ones. Forgotten information stays removed after restart.

### 12 · Game room and offline opponents

Add an original game room with tic-tac-toe, four-in-a-row and chess. Offer two people sharing the laptop or one person playing against a local computer opponent. Let either voice announce moves, explain legal choices and adjust difficulty. Keep the game rules in code.

**Try it** — “Friday, start an offline chess game against me.” Then “Move my knight from G1 to F3.” Separately, “Open Chess.com” launches the website.

**Pass when** — Both game modes work without internet. Reject illegal or ambiguous moves and support pause, rematch and restart. The local opponent plays only in the offline game, never in live online matches.

### 13 · Two-hand gestures and gesture training

Add optional pointing, pinch, drag, drop and two-hand resizing. Stop camera capture on demand. With permission, save labeled hand landmarks from separate sessions. Compare gesture rules with a trained classifier on a held-out session.

**Try it** — Point at a document, pinch to select it and say “Summarize this.” Move a hand out of frame and switch the camera off.

**Pass when** — At least nine of ten intended drops succeed. Lost tracking cancels a grab. Report classification quality, false actions and latency. Keep the trained model only if it improves control without more accidental actions.

### 14 · Complete tasks across apps and recover

Combine voice, selection, screen context, saved routines and model handoffs. Track completed steps, verify each result and support interruption, resume and rollback where possible. Keep a visible stop control. Ask what “this” means when more than one target fits.

**Try it** — “Find this project note, ask my coding assistant for a fix, show the changes, run the approved test and draft an email with the result.”

**Pass when** — A lost connection, closed tab or failed test leads to a clear recovery choice. Resume without repeating completed actions. A rejected patch leaves files untouched. The email remains a draft until separately confirmed.

### 15 · Package, evaluate and showcase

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

All pass criteria for Phases 05–15 are proposed targets. Voice and keyboard control remain available with the camera off. Each phase ends with a personal review and fixes before the next begins.
