# Phase 05 · App commands and a first study session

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

The command tests matched all 20 sample phrases to the intended destination. That measures parsing. The desktop voice test used simulated speech and forced previews. It checked both agents, spoken launch and search, file-picker intent, interruption, clap, mute and local answers. A separate live Windows test opened Calculator and verified that switching reused the same window. The study test used the real local model with the example above and no cloud calls.

For personal review, try 20 real spoken commands across your preferred apps. Record the recognized words and whether the right destination opened. The goal is at least 19 correct launches or searches. Report any wrong destination or unintended action, even if the total meets the target.
