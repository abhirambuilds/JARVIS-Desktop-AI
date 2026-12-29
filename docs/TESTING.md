# JARVIS · Testing guide

## Phase 01 performance lab

Windows 11 performance lab, build 0.1.0. Open the performance lab from the Normal mode workspace. The hands-free checks are at the end of this guide.

## Your test

1. Plug in the laptop and close any other programs using the webcam. Double-click **Start JARVIS.cmd**. Choose **Open lab** and wait for **Local service online**. The app starts with the camera and microphone off.
2. Click **Check mic** and speak for four seconds. Confirm **Mic detected**. If you see **Mic blocked**, check Windows Settings → Privacy & security → Microphone → Let desktop apps access your microphone. Check Camera permissions there too.
3. Select **High** and **Full test**, then click **Start benchmark**. Keep the window visible. Watch the scene for 30 seconds. Confirm the webcam preview appears and the speech and token measurements begin updating after warm-up. The CPU stage runs for five minutes. A 30-second Vulkan trial follows when detected. Allow extra time for model loading.
4. Check the preview disappears at the end. Select **Light** and repeat. Keep the same app window open to retain both sets of readings. Click **Export JSON** and save the comparison. Results only persist if exported.
5. Review the CPU rows. The goal for each five-minute combined run is at least 95% of frame intervals at or below 33 ms. Report stuttering, camera failures, missing metrics, or a missed target. A quick test checks operation only.

**Send back** the exported JSON and a short verdict.

> Phase 01 / 0.1.0 / PASS or FIX  
> Mic and camera worked? ___  
> Last successful step ___ / Expected ___ / Observed ___  
> Approve Phase 02? ___

**Stop benchmark** cancels the current stage, closes the preview and keeps completed rows. Minimizing the app also cancels an active test. Closing the window ends the local service. The app never needs a paid API key.

## What the numbers mean

| Reading | Measurement |
| --- | --- |
| FPS, P95, ≤ 33 ms | Browser animation frame intervals at a fixed 1280 × 720 WebGL drawing buffer. These are presentation timing estimates. The exported frame array is in milliseconds. |
| High / Light | 139,264 / 46,080 particles. The webcam requests 640 × 360 at 30 / 15 fps respectively. Actual delivery depends on the device. |
| CPU and peak GiB | Whole-machine processor use and total RAM minus available RAM sampled about once a second. Other apps affect both. |
| Speech delay | Mean time for local faster-whisper tiny.en, CPU int8, to recognize a fixed 16 kHz English sample. Excludes sample duration and model setup. The separate mic check measures signal level only. |
| Qwen3 4B | Mean generation speed from Ollama evaluation counts and durations. First token is wall time to first streamed text. Only completed requests count. The same prompt, seed and 64-token cap apply to CPU and Vulkan. |
| Vulkan | The app checks for a Vulkan device in its own Ollama process, then verifies positive GPU placement for the trial and zero GPU placement for CPU. A trial is shorter than the full CPU run. |
| Warm-up | Before each combined stage, both models run once. The report keeps warm-up values separately and excludes them from averages. |

The local service uses a random loopback port and a per-launch WebSocket key. Webcam frames and microphone audio stay in the renderer. Exports include hardware and model details, the fixed prompt, timing series and aggregate counts. They contain no camera images or microphone recordings. Check the destination if you save to a synced folder.

## Development

The existing laptop is set up. For a fresh Windows installation with Python 3.13, Node 24, Windows English speech and Ollama installed, run **Setup.cmd** with internet access. This installs the locked dependencies and downloads Qwen3 4B and the tiny.en checkpoint. It uses the normal Ollama model store. The Python environment and speech assets live under %LOCALAPPDATA%\Jarvis\phase01. Subsequent benchmark runs use local files.

- **desktop/** launches the service and Electron window, limits permissions and handles native report saving.
- **src/** holds the React UI, WebGL scene, benchmark controller and statistics.
- **backend/** handles FastAPI, telemetry, local speech and isolated Ollama inference.
- **tests/** checks the measurement logic and runs a desktop smoke test with simulated media devices and real models. Close the app before running the smoke test.

```powershell
npm.cmd run build
npm.cmd test
$env:PYTHONPATH = 'backend'
& "$env:LOCALAPPDATA\Jarvis\phase01\venv\Scripts\python.exe" -m unittest discover -s tests -v
npm.cmd run smoke
```

The smoke test saves diagnostic screenshots and JSON under tmp/. After changing the UI, rebuild before launching. To recover a missing model, run the setup script again and reopen the app.

## Phase 05 voice and camera checks

Build with `npm.cmd run build`. In PowerShell, run each smoke test with one flag set at a time. These checks use synthetic speech, fake devices and forced desktop previews.

```powershell
npm.cmd run smoke -- --standby
npm.cmd run smoke -- --hands-free
$env:JARVIS_VOICE_ONLY='1'
npm.cmd run smoke
Remove-Item Env:JARVIS_VOICE_ONLY
$env:JARVIS_HALO_ONLY='1'
npm.cmd run smoke
Remove-Item Env:JARVIS_HALO_ONLY
```

The Halo Desk test arms standby, checks the cinematic wake sequence, opens a simulated camera, hides and restores its preview, opens the guide and checks camera release. It also times a simulated WhatsApp launch, tests interruption and checks both wake names. The voice test checks a non-speech tone and the Windows date as well as ordinary voice requests. The clock unit tests use fixed local dates for month and year boundaries and leap days. Check room acoustics, camera framing and Windows sign-in separately. Follow [Phase 05](PHASE-05.md).

When adding a command, update the relevant destination or desk command registry and its tests. Add conversational phrases to the guide with their handlers. Check both modes and document whether microphone or camera access is needed.


## Phase 06–10 desktop checks

After building, close other JARVIS windows. Run one Electron smoke test at a time.

| Flag or command | Coverage |
| --- | --- |
| `JARVIS_REVEAL_ONLY=1` | Full Earth/Moon opening reveal frame pacing (`≤ 33 ms`), chapters, reduced motion, and workspace transition. |
| `JARVIS_ROUTING_ONLY=1` | Direct routes, local Qwen3 streaming, offline/privacy guards, and routing report export. |
| `JARVIS_REVIEW_ONLY=1` | Draft edits, invalidation, spoken approval, readback, duplicate confirmation and cancellation. External handoffs are simulated. |
| `JARVIS_WORKSPACE_ONLY=1` | Workspace commands, snap/lock, gesture trainer consent, virtual model preview/cancel, crop OCR and local tutor with a generated study screen. |
| JARVIS_MISSION_ONLY=1 and JARVIS_TEST_VISION=1 | Unit conversion, guided study checklist and timers, capsule restore, a synthetic Settings label, camera tool switching through synthesized speech, then camera release. No live OS input. |
| `JARVIS_STUDY_ONLY=1` *(+ `JARVIS_TEST_VISION=1`)* | Symbol uncertainty warnings, reset, single-click and keyword targeting, plus local `qwen3-vl:2b` diagram description and floating note with a generated image, follow-up and cancellation. |
| `JARVIS_READER_ONLY=1` | Phase 11 Reading Desk opened from Normal mode and Capsule drawer, hit-test bounds, layout screenshot, and `Esc` close. |
| `./tests/ocr-scenes.ps1` | Windows OCR on 20 generated problem text crops (`20/20` exact). |
| `npm.cmd test` | Node checks covering desk/speech corpus, Phase 06 journeys, Phase 07 gesture sequences, Phase 08 ML audit/holdout, Phase 09 STL/OBJ/simulator regressions, Phase 10 target/uncertainty checks, and Phase 11 document sessions/voice/20 selection fixtures. |

Set a smoke flag with `$env:JARVIS_STUDY_ONLY='1'`, run `npm.cmd run smoke`, then clear the flag with `Remove-Item Env:JARVIS_STUDY_ONLY`. Never run two Electron smoke tests simultaneously or rebuild `dist/` while one is running. Use [tests/owner-trials.html](../tests/owner-trials.html) and the [owner checklist](OWNER-REVIEW.md) for real microphone, sign-in, webcam and screen selection trials.
