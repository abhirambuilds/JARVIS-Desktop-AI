# Phase 05 · Hands-free JARVIS and Halo Desk

## Start by voice

1. Run **[Start Hands-Free.cmd](../Start%20Hands-Free.cmd)** once and wait for a short ready sound. Windows may require microphone permission. The tray listener uses the default microphone. For future sessions, right-click the tray icon and opt into **Start listening at Windows sign-in**. Uncheck that option to turn it off.
2. Say **“Jarvis, wake up”** or **“Friday, wake up.”** The Normal mode Earth interface appears. You can combine the name and request, for example “Jarvis, open WhatsApp.” The launch, search and study commands below still work.
3. Say **“Activate Halo Desk.”** This enables a mirrored camera view, a local clock and an interactive 3D model. “Activate Holo Desk” works too. If the camera is unavailable, voice controls still work. Say **“Normal mode”** or **“Camera off”** to release the camera.
4. Say **“Background mode”** to hide JARVIS, release the camera and return to wake listening. **“Go to sleep”** leaves the window visible in standby. **“Mute microphone”** ends capture. The tray menu also has **Mute and show** and **Quit JARVIS**.

A fully closed app cannot hear you. A locked or sleeping laptop needs to be unlocked or resumed first. Closing the voice panel, entering Routing or opening the performance lab ends the assistant mic session. Run the hands-free launcher again to rearm it. The ordinary launcher starts with the microphone off.

## Voice and finger controls

| Say or do | Result |
| --- | --- |
| “Show commands” / “Hide commands” | Open or dismiss the reference in either mode. The destination list comes from the same registry that launches apps. |
| “Jarvis, stop” / “Friday, stop” | Interrupt either voice or discard a pending reply. This requires a live mic. An app launch already dispatched cannot be undone by stopping speech. |
| “Next model” / “Previous model” | Cycle through Orbital drive, Flux knot and Crystal lattice. These are built-in 3D demonstrations. |
| “Zoom in”, “Zoom out”, “Rotate left”, “Rotate right”, “Reset view” | Transform the current model. |
| “Show menu” / “Hide menu” | Toggle the circular tool wheel. |
| Point your index finger, then touch thumb to index | Select a highlighted tool. Pinch away from the tools to move the model. Release to drop it. |
| Pinch with both hands | Spread or close your hands to scale. Tilt the line between them to turn the model. |

Normal mode listens for a follow-up for 20 seconds after a spoken answer. Halo Desk stays in command mode while listening. Other voices nearby could trigger actions. Use **Preview only** for a practice session. Turn it off before activating the camera by voice. The camera and hand tracking run locally. The app restricts network connections from the camera view to its local service. In testing, the browser blocked a MediaPipe telemetry request to Google and hand tracking continued. The build fetches the pinned hand model once and verifies its checksum. No camera frames are saved.

The first response time in the voice panel runs from the last detected speech frame to a visible answer, command result or interruption. It includes silence detection and recognition. App loading and full spoken playback take additional time. Short commands use a lightweight recognizer first. Searches and unfamiliar words go through the larger local recognizer when installed.

## Standard launcher and preview

Run **Start JARVIS.cmd → Voice** or press **Ctrl + Shift + J**. Type a command without enabling the microphone, or enable it and say “Jarvis, open Calculator.” Either agent accepts “Wake up” followed by its name and a command. Try **Preview only** first. It checks the command locally without launching apps, opening the picker or sending a search. The separate **Preview** button plays the selected voice.

## Five-minute review

| Try | Check |
| --- | --- |
| With preview on, say “Friday, search Google for solar energy” | Check the topic on screen. No browser should open. |
| Type “Open code” | Expect a clarification. No command should run. |
| Turn preview off and say “Jarvis, open Calculator” | Calculator opens. After a few seconds try “Jarvis, switch to Calculator” to reuse its window. |
| “Wake up Friday, open Google and search for Kirchhoff’s laws” | Chrome opens a Google search. The search text goes to Google. |
| “Jarvis, open study material” | Pick a trusted PDF, PPT or PPTX file. Windows opens it in its associated viewer. Cancel to leave files closed. |
| **Routing → Handling → Study a line · local only** | Choose **Try a circuits example → Ask tutor**. The answer should relate constant voltage to zero current. Cloud usage should stay unchanged. |

## Studying a real problem

Copy the exact sentence or equation into **Line or problem**. Add the preceding step, diagram labels, assumptions and given values to **Surrounding notes**. Pick a hint, explanation, solution, answer check or similar exercise. Enter a specific question, then select **Ask tutor**.

For example, replace the constant voltage with a linear rise from 5 V to 7 V in 2 ms. Keep the capacitance at 10 μF. Ask for the current during the rise. With the passive sign convention the expected result is 10 mA. Remove the duration and check whether the tutor asks for it.

The local model receives only your pasted study input and instructions for the current request. It cannot see the open document or your screen. No source or arithmetic verification is performed yet. Check the output against your course material. [See the planned engineering study workflow](STUDY-PLAN.md).

## Supported destinations

- Chrome, Google Search, Gmail, Calendar, YouTube, Chess.com and ChatGPT web.
- ChatGPT Classic, WhatsApp and Claude use their registered Windows apps when available, with web fallbacks for missing registrations.
- Calculator, Notepad, PowerPoint, VS Code and File Explorer. Windows may prevent another process from taking focus. Check the taskbar if this happens.
- Study material, lecture notes, lecture slides, PDF or PPT all lead to the local picker. Documents are opened in their normal viewer.

Web destinations request a browser tab and may open another copy. Opening a destination does not submit a prompt or send a message. Only approved destinations and explicit search syntax are supported. Search queries are encoded as data. A launch acknowledgement means the request was dispatched. Checking page content is a later phase.

## Evidence and limits

The automated cold-start test opened the listener with a simulated mic and checked tray creation, window reveal and mute. The Halo Desk test used synthetic speech and a simulated camera. It verified wake, switching, model changes, zoom, the command guide, camera release, WhatsApp preview and stop during playback and a pending question. The gesture tests used synthetic hand coordinates. Real hand tracking, voice accuracy in your room and automatic launch after a Windows sign-in still need a personal trial.

The command tests matched all 20 sample phrases to the intended destination. That measures parsing. The desktop voice test used simulated speech and forced previews. It checked both agents, spoken launch and search, file-picker intent, interruption, clap, mute and local answers. A separate live Windows test opened Calculator and verified that switching reused the same window. The study test used the real local model with the example above and no cloud calls.

For personal review, try 20 real spoken commands across your preferred apps. Record the recognized words and whether the right destination opened. The goal is at least 19 correct launches or searches. Report any wrong destination or unintended action, even if the total meets the target.
