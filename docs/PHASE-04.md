# Phase 04 routing review

Open **Routing** in JARVIS. The panel lets you preview the route, run one request, inspect which model handled it, and export route timings.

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
| Live cloud comparison | Pending a locally configured Groq key. |

The session holds up to 24 recent outcomes in memory. The export counts successful responses per route and includes average duration. A successful response means the action completed or the answer passed structure checks. Review answer quality separately. **Stop waiting** dismisses the result. It cannot recall data already sent.

## Optional cloud check

Use your own Groq key if you want to try the live cloud routes. Supply it to the app process as **GROQ_API_KEY**, or put the key alone in **%LOCALAPPDATA%\Jarvis\phase04\groq-key.txt** and restart JARVIS. Keep that file outside the repository. The routing panel never receives the key. The console shows whether Groq is configured.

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

[Groq structured output](https://console.groq.com/docs/structured-outputs) · [Ollama structured output](https://docs.ollama.com/capabilities/structured-outputs)
