# Phase 04 routing review

Open **Routing** in JARVIS. The panel lets you preview the route, run one request, inspect which model handled it, and export route timings.

## Quick comparison

1. With **Groq configured** visible, select **Load comparison example** on a blank form. It fills in a public Moon lesson prompt without sending anything.
2. Select **Preview route**. Expect local handling until you approve sharing. Read the public text, tick **Approve sharing this text once**, then select **Compare models**.
3. Check for a Groq answer and a Qwen3 answer with separate timings. The approval box should clear. Only one cloud call is needed.
4. Turn on **Force offline for this request** and select **Preview route** again. Expect **Local · Qwen3** and no extra cloud call.

## Other checks

| Test | What to do | Expected |
| --- | --- | --- |
| Direct command | Enter “What time is it?” in **On this device** | Direct command with the current system time |
| Local answer | Enter “Explain one reason the Moon has phases” | Local Qwen3 reply |
| Offline | Select **Public planning** and turn on **Force offline for this request** | Local Qwen3 with an offline reason |
| Voice | Wake either agent and ask “Explain what a lunar eclipse is” | Local response. JARVIS or FRIDAY speaks the answer. Long answers are shortened for playback and shown in full on screen |
| Export | Select **Export timings** after completed requests | JSON with route, elapsed time and outcome |

![Local Qwen3 response and route history](assets/routing.png)

## Automated review

| Check | Result |
| --- | --- |
| Route selection | 20/20 expected routes across direct, local, public and mixed requests. No provider calls are needed for this pack. |
| Live desktop run pictured above | 1/1 direct and 1/1 local answers returned. The clock lookup rounded to 0 ms and the Qwen3 4B answer took 6,033 ms. These are individual observations. |
| Voice question | FRIDAY answered a simulated microphone question using the live local model and offline speech output. |
| Cloud simulation | Mock responses covered one-time consent, the same prompt sent to both models for comparison, mixed request isolation, quota cooldown, lost connection and malformed answers. |
| Live cloud comparison | The same public Moon lesson prompt returned a two-step plan from Groq GPT-OSS 20B in 807 ms and local Qwen3 4B in 5,249 ms. One run per model, with the local model already warm. |
| Live mixed request | Groq suggested demonstration materials from a public excerpt. Qwen3 adapted the plan to a fictional class named Bluebird and a ten-minute limit in the private input. End-to-end time was 8,995 ms. |
| Live export | Five successful records across four routes. Two Groq calls consumed 591 tokens in total. The report excluded the lesson prompt, class name, answers and key. |

The session holds up to 24 recent outcomes in memory. The export counts successful responses per route and includes average duration. A successful response means the action completed or the answer passed structure checks. Review answer quality separately. **Stop waiting** dismisses the result. It cannot recall data already sent.

## Optional cloud check

After setup, run **Configure Groq.cmd** and enter your key at the hidden prompt. Restart JARVIS. Run the same helper to replace a key. To remove it, delete **JARVIS-Desktop-AI/Groq** from Windows Credential Manager. The **GROQ_API_KEY** environment variable takes precedence over the saved credential. Older installations can still load a legacy key file under **%LOCALAPPDATA%\Jarvis\phase04**. The routing panel never receives the key.

- For **Public planning**, enter a public topic. Review the exact text to be shared, approve it once and run the request.
- In **Public planning**, approve a public prompt and select **Compare models**. A successful Groq answer triggers a local Qwen3 run with the same prompt. The two answers and timings appear side by side. Direct commands and local fallbacks run once.
- For **Private task with a public excerpt**, enter a private task and a separate public excerpt. Check the share preview. Groq receives the excerpt and Qwen3 combines any public advice with the private task locally.
- Change the prompt after approving it and confirm approval resets. You can test guarded local routing with a fictional value such as “Password: sample value.”
- The export contains timing and route metadata. Prompts, answers and API keys are excluded.

## Repeat the checks

Run these commands in PowerShell from the project folder after setup. The desktop test runs local inference and simulates the cloud comparison without sending data to Groq.

```powershell
$env:PYTHONPATH = 'backend'
& "$env:LOCALAPPDATA\Jarvis\phase01\venv\Scripts\python.exe" -m unittest discover -s tests -p test_routing.py -v
npm.cmd run build
$env:JARVIS_ROUTING_ONLY = '1'
try { npm.cmd run smoke } finally { Remove-Item Env:JARVIS_ROUTING_ONLY }
```

For a live repeat, set `$env:JARVIS_LIVE_GROQ = '1'` before the routing smoke test and clear it with `Remove-Item Env:JARVIS_LIVE_GROQ` afterward. This opts into two Groq requests with fixed public examples and uses account quota. The test also checks the local comparison, the mixed result and the exported JSON.

[Groq structured output](https://console.groq.com/docs/structured-outputs) · [Ollama structured output](https://docs.ollama.com/capabilities/structured-outputs)
