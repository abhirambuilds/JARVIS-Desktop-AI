# Phase 05 · Hands-free JARVIS and Halo Desk

## Start by voice

1. Run **[Start Hands-Free.cmd](../Start%20Hands-Free.cmd)**. The cinematic opening plays while the microphone starts. Say **“Skip opening”** to skip ahead. Windows may ask for microphone access. For voice launch after a restart, use **Start listening at Windows sign-in** in the JARVIS tray menu. The same checkbox turns it off.
2. From the tray listener, say **“Jarvis, wake up”** or **“Friday, wake up”**. The window opens with the startup animation. A name alone also wakes it unless **Clap after name** is on. With that option enabled, follow the name with a clap. A combined request such as “Jarvis, open Calculator” works in one breath.
3. Say **“Activate Halo Desk”**. The animated Entity opens with the camera off. Say **“Activate cam”** to enable the local mirrored feed. The microphone stays ready for commands. Say **“Show commands”** for the voice guide or move the pointer for controls. Say **“Camera off”** to release the camera and stay in Halo Desk, or **“Normal mode”** to return to the Earth interface.
4. Say **“Background mode”** or close the hands-free window while its mic is on to return to the tray. This releases the camera. **“Go to sleep”** keeps the window visible in standby. **“Mute microphone”** ends capture. **“Jarvis, switch off”** and **Quit JARVIS** in the tray menu exit the application.

A fully closed app cannot hear you. A locked or sleeping laptop needs to be unlocked or resumed first. Closing the voice panel, entering Routing or opening the performance lab ends the assistant mic session. Run the hands-free launcher again to rearm it. The ordinary launcher opens the voice console and attempts to enable the microphone. Use the console or tray menu to mute it.

## Voice and camera controls

| Say or do | Result |
| --- | --- |
| “Show commands” / “Hide commands” | Open or dismiss the reference in either mode. The destination list comes from the same registry that launches apps. |
| “Jarvis, stop” / “Friday, stop” | Interrupt either voice or discard a pending reply. This requires a live mic. An app launch already dispatched cannot be undone by stopping speech. |
| “Hide preview” / “Show preview” | Hide or show the mirrored video while keeping the camera **on**. |
| “Retry camera” | Reconnect if the camera was unavailable or disconnected. |
| “What is today's date?” / “What time is it?” | Read the Windows clock directly. Both agents use the local time zone. |
| “What day is tomorrow?” / “What was yesterday’s date?” | Calculate the adjacent calendar day locally. |

Normal mode listens for a follow-up for 20 seconds after a spoken answer. Halo Desk stays in command mode while listening. Other voices nearby could trigger actions. Use **Preview only** for a practice session. Turn it off before activating the camera by voice. The video feed stays on the device. No camera frames are saved or sent to the model. Open the optional 3D model library by voice. See the [owner review](OWNER-REVIEW.md) for gesture and study commands.

Silero checks the sound for human speech before transcription. Short, unaddressed greetings require a second recognition check. This reduces false activations from non-speech sounds. It cannot separate a nearby person's voice from yours.

The first response time in the voice panel runs from the last detected speech frame to a visible answer, command result or interruption. It includes silence detection and recognition. App loading and full spoken playback take additional time. Short commands use a lightweight recognizer first. Searches and unfamiliar words go through the larger local recognizer when installed.

**Speech began** measures the time from the last detected voice frame to the first playback event. A small local Parakeet model checks short phrases first. Whisper supplies a second opinion and handles longer requests. Fixed responses use local audio clips. Spoken answers can begin before the full text has finished generating. Saying “stop” cancels queued speech.

### Response times on the development laptop

Two test runs used synthetic voice input and muted playback. Both columns start at the last detected speech frame. The playback event measures when the player starts. It excludes any extra speaker or Bluetooth delay.

| Request | First text | Speech starts |
| --- | ---: | ---: |
| Open WhatsApp (simulated launch) | 310–316 ms | 344–346 ms |
| Why does the moon have phases? (local model) | 1,544–1,664 ms | 2,384–2,493 ms |

An earlier run of the same question took 2,119 ms to text and 4,514 ms to playback. The launch test used real local speech recognition and a cached acknowledgement. It intercepted the launch before Windows opened WhatsApp. These are sample timings. Cold starts, background load, microphone quality and the length of your request can change them.

## Actions and task handoffs

| Say | Result |
| --- | --- |
| “Show app commands”, “Show task commands”, “Show Halo commands” | Jump to the corresponding page of the voice guide. |
| “Open Calculator and Notepad”, “Close Calculator and Notepad” | Runs a group of up to four recognized destinations. Check each normal Windows save prompt. |
| “Minimize Calculator”, “Restore Calculator”, “Maximize Calculator”, “Switch to Calculator” | Controls an existing window. If several windows match a close request, bring the intended window forward first. |
| “Close Gmail”, “Close YouTube” | Checks the selected tab’s site in Chrome or Edge using English browser controls. For inactive tabs, first select the site. “Close Chrome” requests closure of the browser window, including its tabs. |
| “Close study material” | Checks the last file opened with the picker against PowerPoint or a selected local PDF in Chrome or Edge. |
| “Search YouTube for linear algebra”, “Volume up”, “Volume down”, “Toggle mute”, “Play pause”, “Next track”, “Previous track” | Search YouTube or send a media control to Windows. |
| “Ask ChatGPT to design a calculator”, “Ask Claude to explain recursion” | Read back a request. After opening an assistant, “Type this prompt” also accepts follow-up dictation. |
| “Draft an email”, “Draft a WhatsApp message” | Collect an email address or international phone number, subject when applicable and message. |
| “Change the message to …”, “Yes, confirm”, “Cancel” | Correct, approve or discard the pending request. Each turn has a 90-second timeout. |

Confirmation opens a browser link containing the prompt or draft, which can appear in browser history. Chat services may submit the prompt immediately or require input. Check the destination for the result. Use the final Send control in Gmail or WhatsApp. A fully automated message send and verification of generated projects are later roadmap items.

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

- Chrome, Edge, Google Search, Gmail, Calendar, YouTube, Chess.com, ChatGPT web, Google Drive, Google Maps, GitHub, Gemini, LinkedIn and Spotify.
- ChatGPT Classic, WhatsApp and Claude use their registered Windows apps when available, with web fallbacks for missing registrations.
- Calculator, Notepad, Word, Excel, PowerPoint, Paint, VS Code and File Explorer. Windows may prevent another process from taking focus. Check the taskbar if this happens.
- Study material, lecture notes, lecture slides, PDF or PPT all lead to the local picker. Documents are opened in their normal viewer.

Web destinations request a browser tab and may open another copy. Opening a destination does not submit a prompt or send a message. Task handoffs use the separate confirmation flow above. Search queries are encoded as data. A launch acknowledgement means the request was dispatched. Checking page content is a later phase.

## Evidence and limits

The automated Halo Desk test uses synthetic speech and a simulated camera. It checks wake from the tray, opening animation and audio playback state, switching modes, hiding and restoring the preview, camera release, showing the command guide, simulated app launch and interruption. Unit tests cover clock phrases, calendar boundaries and rejection of synthetic noise. Check speech accuracy in your room, camera framing and sign-in launch on your next Windows session.

The command tests matched all 20 sample phrases to the intended destination. That measures parsing. The desktop voice test used simulated speech and forced previews. It checked both agents, spoken launch and search, file-picker intent, interruption, clap, mute and local answers. A separate live Windows test opened Calculator and verified that switching reused the same window. The study test used the real local model with the example above and no cloud calls.

For personal review, try 20 real spoken commands across your preferred apps. Record the recognized words and whether the right destination opened. The goal is at least 19 correct launches or searches. Report any wrong destination or unintended action, even if the total meets the target.
