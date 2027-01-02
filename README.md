<div align="center">

<img src="docs/assets/hero.svg" alt="JARVIS orbital visualization" width="100%"/>

# JARVIS

**A multimodal AI desktop assistant for Windows**

![Platform](https://img.shields.io/badge/Windows-11-0078D4?logo=windows11)
![Version](https://img.shields.io/badge/build-0.1.0-39c8c8)
![Phase](https://img.shields.io/badge/Phases-05_to_20_in_review-1680bb)
![Stack](https://img.shields.io/badge/AI-local_first-183044)

[Overview](#overview) · [Roadmap](#roadmap) · [Getting started](#getting-started) · [Benchmarks](#phase-01-benchmarks) · [Architecture](#architecture)

</div>

## Try the Windows candidate

RC2 is an unsigned local build. In the packaged folder, run **Setup runtime.cmd** once with Python 3.13 x64 installed. It creates a dedicated Python environment under `%LOCALAPPDATA%\Jarvis\runtime\0.1.0-rc2`. First setup downloads dependencies and speech assets. Keep several GB free. The package contains Electron, the desktop app and a synthetic lesson. It uses existing local models when available.

- **Show demo.cmd** opens a three-page circuit lesson, a matching slide deck and local chess in an isolated test profile. The preview closes itself. No live inbox or camera is needed.
- **Start JARVIS.cmd** opens the full app. Say **Open notes**, **Show routines** or **Open game room**. Use **Show commands** and select Tasks for examples.
- **Mission Control** shows median and P95 times for the latest 20 text and speech responses. The local test suite does not measure your room or microphone.
- **Gmail and WhatsApp** open browser drafts. Verify the signed-in account and send manually. Draft URLs may remain in browser history. AI handoffs replace your clipboard only after review and require manual paste.
- **Memory** indexes documents only on request. Preferences use Windows account protection. The local SQLite index is readable by your Windows account.

For a source build, see the setup section below. [Review evidence and remaining work](docs/ANTIGRAVITY-FINAL-HANDOFF.md) · [Package instructions](docs/PHASE-20.md)

## Overview

JARVIS is a 20-phase Windows desktop AI project combining local inference, speech, gestures, retrieval and controlled desktop actions. The current build includes the hardware performance lab, a cinematic interface and an offline voice console. Choose **JARVIS** for a spoken systems check or **FRIDAY** for a daily briefing. Both have offline voice previews, individual wake phrases and optional clap activation. See the [Phase 03 voice review](docs/PHASE-03.md).

Phase 04 adds local Qwen3 answers and optional Groq planning for explicitly approved public text. The [routing review](docs/PHASE-04.md) includes a repeatable model comparison and the results of the live desktop test.

## Interface

![JARVIS cinematic interface](docs/assets/interface.png)

The opening moves from a target through an orbital tunnel to the Earth and Moon. A scan crosses the night side as city lights appear. Orbital discs separate and dock as the workspace unfolds. An original cinematic sound track follows the opening, with controls to mute and replay. Frame timing appears after the full reveal. See the [Phase 02 review path](docs/PHASE-02.md).

### Hands-free desktop and screen help

When tray startup is enabled, say **“Wake up Jarvis”** or **“Wake up Friday”** after Windows sign-in. Try **“Show keyboard commands”** to filter 211 named mouse, keyboard, navigation and editing actions. Shortcuts act on the foreground app. Use **“Write in Notepad”** for guided dictation.

Ask **“Explain the problem on my screen”** for a floating, spoken note. The local Ollama model `qwen3-vl:2b` reads one active-window snapshot. Ask a follow-up or say **“Refresh screen”** to capture again. **“Search this on ChatGPT”** prepares a text review. Check the content before approving any handoff. For tiny symbols and equations, use **“Study screen”** to select and check a crop.

<p align="center"><img src="docs/assets/live-study-note.png" width="480" alt="Live Screen Note answering a question about a generated two-box diagram"></p>

[Try the owner checklist](docs/OWNER-REVIEW.md) · [Record your trials offline](tests/owner-trials.html)

### Mission Control

**“Jarvis, remind me in ten minutes to check the circuit.”** Manage up to twelve session reminders, record stopwatch laps, reopen numbered tasks and ask for local times around the world. Try **“Friday, response times”** to compare text and speech on your laptop. [Voice upgrades, commands, measurements and project references](docs/VOICE-UPGRADE.md)

Say **“Start a study session”** for a 25-minute focus timer and a checklist. Try “Add task check the circuit,” “Complete next task,” “Pause timer” and “Response times.” Ask **“Convert 72 km/h to m/s”** for an instant local conversion. The timer and checklist live in the current desktop session.

![Mission Control with local system readings and the study checklist](docs/assets/mission-control.png)

**“Capsule mode”** opens a small always-on-top control panel. Review recent actions, protect specific window titles, or preview a selected spreadsheet and save a separate filtered copy. **“Highlight Settings”** searches an active-window snapshot with Windows OCR and local vision. Review protected titles before using it on private screens.

[Five open-source JARVIS references, licenses and design notes](docs/OPEN-SOURCE-REVIEW.md) · [Owner checks](docs/OWNER-REVIEW.md#new-controls-to-test-before-approval)

### Halo Desk

Run **Start Hands-Free.cmd** to open the window and start listening. Say **“Activate Halo Desk.”** The animated Entity starts in voice-only mode. Say **“Activate cam”** to use the mirrored camera and hand tracking, or **“Camera off”** to return to voice-only mode. Say “Hide preview” to keep the camera active without showing the feed. Say **“Show commands”** for the full list and **“Normal mode”** to release the camera. You can interrupt either agent with **“Jarvis, stop”** or **“Friday, stop.”**

While the camera is live, say **“Radial menu”** or hold three fingers and point to one of 11 tools. Say **“Model gestures”** to orbit with a pinch. Two pinches control pan, zoom and roll. Say **“Desk gestures”** to return to the workspace. Use Guide mode to practice before controlling the foreground app.

![Halo Desk with the animated Entity and a locked study panel](docs/assets/panels.jpg)

[View the voice command guide](docs/assets/commands.png) · [View the virtual print simulator](docs/assets/parts.jpg) · [View screen study](docs/assets/selection.jpg)

Say **“Show app commands”** for all 26 destinations. Try **“Open Calculator and Notepad”**, **“Close Calculator”**, **“Ask ChatGPT to explain a circuit”** or **“Draft an email.”** Review prompts and drafts before confirming. Your browser opens the destination. Complete message sending in Gmail or WhatsApp.

Use **“Background mode”** to hide the window, **“Jarvis, wake up”** to bring it back and **“Jarvis, switch off”** to quit. The local listener needs an unlocked Windows session. The startup animation plays on wake from the tray. Say “Skip opening” to go straight to the voice panel. The tray menu offers optional sign-in startup, mute and quit. Mute the mic from the voice console or tray. [Review privacy, controls and tests](docs/PHASE-05.md).

## Architecture

```mermaid
flowchart LR
  UI["Electron / React / WebGL"] <-->|"WebSocket"| API["Python / FastAPI"]
  API --> SYS["System telemetry"]
  API --> STT["Faster Whisper · CPU"]
  API --> LLM["Ollama · Qwen3 4B"]
  API -->|"Approved public text"| GROQ["Optional Groq · GPT-OSS 20B"]
  LLM --> CPU["CPU"]
  LLM --> VK["Vulkan when detected"]
```

The benchmark renderer uses a 1280 × 720 drawing buffer. The local service measures system load, recognizes speech and generates voice replies. Electron handles report saving and restricts renderer access.

| Component | Technology |
| --- | --- |
| Desktop | Electron, React, TypeScript, Vite |
| Rendering | Three.js, WebGL 2, GLSL |
| Camera | Local mirrored video with voice-controlled preview and release |
| Backend | Python, FastAPI, WebSockets, psutil |
| Speech | Silero speech detection, Parakeet CTC, faster-whisper and Kokoro ONNX |
| Local inference | Ollama, Qwen3 4B Q4_K_M |

## Roadmap

[Read the 20-phase plan](docs/ROADMAP.md) · [Illustrated PDF](docs/JARVIS_20_Phase_Plan.pdf) · [Model guide and engineering study plan](docs/STUDY-PLAN.md)

**Phases 05–10 are ready for owner review.** Try hands-free launch, spoken approval, Halo Desk gestures, local model preview, and screen study. Use **Preview only** to practice app and draft commands. [Open the review checklist](docs/OWNER-REVIEW.md).

**Try the local tutor.** Highlight a line in another Windows app and press **Ctrl + Shift + U**, or say **“Study screen”** and box a problem. Verify the extracted symbols, add surrounding context or describe a diagram, then ask your question. Document-level navigation and source links are planned for Phase 11.

| Phase | Scope | Status |
| --- | --- | --- |
| 01 | Laptop performance | ✅ Complete |
| 02 | Cinematic desktop | ✅ Complete |
| 03 | JARVIS and FRIDAY | ✅ Complete |
| 04 | Local and cloud routing | ✅ Complete |
| 05 | Hands-free launch, Halo Desk and app commands | In review |
| 06 | Natural conversation and spoken approval | In review |
| 07 | Two-hand control across the workspace | In review |
| 08 | Personal gesture training | In review |
| 09 | 3D model library and print preview | In review |
| 10 | Screen understanding and problem selection | In review |
| 11 | PDF and PowerPoint reading desk | [In review](docs/PHASE-11.md) |
| 12 | Engineering tutor and exam practice | [In review](docs/PHASE-12.md) |
| 13 | Local retrieval and personal memory | [In review](docs/PHASE-13.md) |
| 14 | Gmail and WhatsApp conversations | [In review](docs/PHASE-14.md) |
| 15 | Delegate work to other AI tools | [In review](docs/PHASE-15.md) |
| 16 | Repeatable routines for ten daily apps | [In review](docs/PHASE-16.md) |
| 17 | Game room and offline opponents | [In review](docs/PHASE-17.md) |
| 18 | Complete tasks across apps and recover | [In review](docs/PHASE-18.md) |
| 19 | Reliability, privacy and response time | [In review](docs/PHASE-19.md) |
| 20 | Windows release and interview demo | [In review (unsigned RC)](docs/PHASE-20.md) |

## Phase 01 benchmarks

User-approved quick test on Intel Core Ultra 9 285H, Intel Arc 140T and 31.4 GiB RAM. The attached run used the Light preset. These are short-run measurements.

| Load | FPS | Frames ≤ 33 ms | Qwen tokens/s | Speech ms |
| --- | ---: | ---: | ---: | ---: |
| Scene | 120 | 600/600 | — | — |
| CPU combined | 119.8 | 1798/1798 | 16.19 | 508.15 |
| Vulkan trial | 120 | 1800/1800 | 21.13 | 321.40 |

The CPU and Vulkan stages each ran for 15 seconds. Vulkan GPU placement was reported by Ollama. The microphone field remained at “Check mic” in this export. Five-minute sustained performance remains unverified by this report.

## Getting started

Requirements include Windows 11, Python 3.13, Node.js 24, Ollama and Windows English speech.

1. Run **Setup.cmd** with internet access to install dependencies and download local models.
2. Open **Start JARVIS.cmd**.
3. Open **Voice** to preview JARVIS or FRIDAY. Use the mic control to mute or enable listening.
4. Open **Routing** to preview a request or run Qwen3 locally. For optional cloud planning, run **Configure Groq.cmd** and restart JARVIS. Review the [Phase 04 results and cloud setup](docs/PHASE-04.md).
5. For performance tests, open the lab, select a graphics preset and start a benchmark. Camera access begins during combined load. Export the JSON report for comparison.

See [Testing guide](docs/TESTING.md) for the full guided test and measurement definitions. Local models require several GB of disk space. Camera and microphone data stay on the device.

## Project layout

```text
backend/       FastAPI, telemetry, inference and speech
desktop/       Electron main process and preload
src/           React interface, shaders and benchmark controller
scripts/       Setup helpers and artwork generation
tests/         Unit tests and desktop smoke tests
docs/          Testing guide and project artwork
```

## Development

```powershell
npm.cmd run build
npm.cmd test
$env:PYTHONPATH = 'backend'
& "$env:LOCALAPPDATA\Jarvis\phase01\venv\Scripts\python.exe" -m unittest discover -s tests -v
npm.cmd run smoke
```

- `npm.cmd run build`: TypeScript checks (`tsc --noEmit`) and production bundle (`dist/`).
- `npm.cmd test`: 129 Node unit & regression tests including the 234-case speech corpus, 42 Phase 06 conversation journeys, 55 Phase 07 synthetic gesture sequences, Phase 08 ML trainer audit, Phase 09 STL/OBJ/simulator checks, and Phase 10 `study-target` / `study-checks` tests.
- Python suite (`PYTHONPATH=backend`): 104 unittest checks covering intent recognition, session memory, approval replay/invalidation, desktop actions, routing, accessible selection, review routes, and Kokoro end-to-end speech.
- `./tests/ocr-scenes.ps1`: 20/20 exact Windows OCR matches on generated text crops.
- Sequential Electron smoke checks (documented in [Testing guide](docs/TESTING.md)): `--standby`, `--hands-free`, `JARVIS_REVEAL_ONLY`, `JARVIS_VOICE_ONLY`, `JARVIS_HALO_ONLY`, `JARVIS_ROUTING_ONLY`, `JARVIS_REVIEW_ONLY`, `JARVIS_WORKSPACE_ONLY`, `JARVIS_MISSION_ONLY`, and `JARVIS_STUDY_ONLY` (with `JARVIS_TEST_VISION=1` using local `qwen3-vl:2b`).

The smoke test uses simulated media devices and real local models. Close the desktop app before running it. Reports and screenshots generated during testing remain local under `tmp/`. For manual laptop testing across Phases 05–10, open the standalone offline trial sheet [tests/owner-trials.html](tests/owner-trials.html).

---

<div align="center">JARVIS · Phases 01–04 approved · Phases 05–10 in owner review</div>
