<div align="center">

<img src="docs/assets/hero.svg" alt="JARVIS orbital visualization" width="100%"/>

# JARVIS

**A multimodal AI desktop assistant for Windows**

![Platform](https://img.shields.io/badge/Windows-11-0078D4?logo=windows11)
![Version](https://img.shields.io/badge/build-0.1.0-39c8c8)
![Phase](https://img.shields.io/badge/Phases-4_of_20_complete-1680bb)
![Stack](https://img.shields.io/badge/AI-local_first-183044)

[Overview](#overview) · [Roadmap](#roadmap) · [Getting started](#getting-started) · [Benchmarks](#phase-01-benchmarks) · [Architecture](#architecture)

</div>

## Overview

JARVIS is a 20-phase Windows desktop AI project combining local inference, speech, gestures, retrieval and controlled desktop actions. The current build includes the hardware performance lab, a cinematic interface and an offline voice console. Choose **JARVIS** for a spoken systems check or **FRIDAY** for a daily briefing. Both have offline voice previews, individual wake phrases and optional clap activation. See the [Phase 03 voice review](docs/PHASE-03.md).

Phase 04 adds local Qwen3 answers and optional Groq planning for explicitly approved public text. The [routing review](docs/PHASE-04.md) includes a repeatable model comparison and the results of the live desktop test.

## Interface

![JARVIS cinematic interface](docs/assets/interface.png)

The opening moves from a target through an orbital tunnel to the Earth and Moon. A scan crosses the night side as city lights appear. Orbital discs separate and dock as the workspace unfolds. An original cinematic sound track follows the opening, with controls to mute and replay. Frame timing appears after the full reveal. See the [Phase 02 review path](docs/PHASE-02.md).

### Halo Desk

Run **Start Hands-Free.cmd** to open the window and start listening. Say **“Activate Halo Desk.”** The camera view mirrors your movements. Pinch to move a model or pinch with both hands to resize and turn it. Say **“Show commands”** for the full list and **“Normal mode”** to release the camera. You can interrupt either agent with **“Jarvis, stop”** or **“Friday, stop.”**

![Voice reference with available commands in Halo Desk](docs/assets/commands.png)

Say **“Show app commands”** for all 26 destinations. Try **“Open Calculator and Notepad”**, **“Close Calculator”**, **“Ask ChatGPT to explain a circuit”** or **“Draft an email.”** Review prompts and drafts before confirming. Your browser opens the destination. Complete message sending in Gmail or WhatsApp.

Use **“Background mode”** to hide the window, **“Jarvis, wake up”** to bring it back and **“Jarvis, switch off”** to quit. The listener needs a running Windows session. The tray menu offers optional sign-in startup, mute and quit. Regular **Start JARVIS.cmd** keeps the mic off on launch. [Review privacy, controls and tests](docs/PHASE-05.md).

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
| Hand tracking | MediaPipe Hand Landmarker, local WASM |
| Backend | Python, FastAPI, WebSockets, psutil |
| Speech | Local Parakeet CTC, faster-whisper, Kokoro ONNX and microphone voice activity detection |
| Local inference | Ollama, Qwen3 4B Q4_K_M |

## Roadmap

[Read the 20-phase plan](docs/ROADMAP.md) · [Illustrated PDF](docs/JARVIS_20_Phase_Plan.pdf) · [Model guide and engineering study plan](docs/STUDY-PLAN.md)

**Phase 05 is ready to try.** Open **Voice** and type “Open Calculator” or say “Jarvis, open study material” after enabling the microphone. Use **Preview only** to check a destination without opening it. [See the supported commands and review steps](docs/PHASE-05.md).

**Try the local tutor.** Open **Routing → Handling → Study a line · local only** and choose **Try a circuits example → Ask tutor**. Or open a PDF or PowerPoint presentation and paste the exact line, surrounding notes and your question. Automatic screen selection, source links and verified calculation checks are planned.

| Phase | Scope | Status |
| --- | --- | --- |
| 01 | Laptop performance | ✅ Complete |
| 02 | Cinematic desktop | ✅ Complete |
| 03 | JARVIS and FRIDAY | ✅ Complete |
| 04 | Local and cloud routing | ✅ Complete |
| 05 | Hands-free launch, Halo Desk and app commands | In review |
| 06 | Natural conversation and spoken approval | Planned |
| 07 | Two-hand control across the workspace | Planned |
| 08 | Personal gesture training | Planned |
| 09 | 3D model library and print preview | Planned |
| 10 | Screen understanding and problem selection | Planned |
| 11 | PDF and PowerPoint reading desk | Planned |
| 12 | Engineering tutor and exam practice | Planned |
| 13 | Local retrieval and personal memory | Planned |
| 14 | Gmail and WhatsApp conversations | Planned |
| 15 | Delegate work to other AI tools | Planned |
| 16 | Repeatable routines for ten daily apps | Planned |
| 17 | Game room and offline opponents | Planned |
| 18 | Complete tasks across apps and recover | Planned |
| 19 | Reliability, privacy and response time | Planned |
| 20 | Windows release and interview demo | Planned |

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
3. Open **Voice** to preview JARVIS or FRIDAY. Select **Enable mic** when ready.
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

The smoke test uses simulated media devices and real local models. Close the desktop app before running it. Reports and screenshots generated during testing remain local under `tmp/`.

---

<div align="center">JARVIS · 4 of 20 phases complete</div>
