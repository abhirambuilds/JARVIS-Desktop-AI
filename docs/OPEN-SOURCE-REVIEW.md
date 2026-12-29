# Desktop integrations through Phase 10

I selected five JARVIS projects for their relevance to a Windows laptop, their documented capabilities and how well their ideas fit the existing voice, vision and approval paths. This is a project-specific shortlist. None of these repositories runs as a separate service on the laptop.

| Reference | Upstream license | What changed here |
| --- | --- | --- |
| [Sukeesh / Jarvis](https://github.com/sukeesh/Jarvis) | MIT | Adapted the [length](https://github.com/sukeesh/Jarvis/blob/0c62c730de3af69d0105d0bbc7c65feee25c6f67/jarviscli/plugins/length_conv.py) and [speed](https://github.com/sukeesh/Jarvis/blob/0c62c730de3af69d0105d0bbc7c65feee25c6f67/jarviscli/plugins/speed_conv.py) units for [local speech and text conversion](../src/conversions.ts). The new code uses one base per dimension, exact ratios and a check for incompatible units. [MIT notice distributed with the app](../public/Sukeesh-Jarvis-LICENSE.txt). |
| [Microsoft JARVIS / HuggingGPT](https://github.com/microsoft/JARVIS) | MIT | Its staged task planning inspired a bounded workflow. “Start a study session” checks for a running timer, preserves pending work or prepares a checklist, starts a countdown and displays the steps. The steps are fixed local functions. |
| [OpenJarvis](https://github.com/open-jarvis/OpenJarvis) | Apache 2.0 | Its emphasis on evaluating on-device agents inspired the [Mission Control](../src/mission-control.tsx) performance display. Two separate series show median and nearest-rank 90th percentile for the last 20 available response and speech timings. The chart leaves missing samples blank. |
| [Gladiator07 / JARVIS](https://github.com/Gladiator07/JARVIS) | MIT | Its spoken system status inspired a lightweight, authenticated [vitals endpoint](../backend/server.py). Ask either voice about CPU, memory or battery. Mission Control samples every four seconds while open. |
| [EricTechPro / jarvis](https://github.com/EricTechPro/jarvis) | AGPL-3.0 | Its screen pointing inspired a read-only guide. Windows OCR highlights a unique matching line on a snapshot. Ambiguous text asks for clarification. Other requests can use local vision. A highlight cannot generate clicks. |

Only the Sukeesh conversion tables were adapted from upstream code. The other four entries describe design references implemented in this codebase. No upstream agent runtimes, prompts, voices, weights or artwork from those five projects are bundled.

## Camera design references

The active tracker is [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe). The existing app ships the hand landmark model locally. These references cover camera tracking, recognition, spatial interaction and gesture applications. They do not all use the same hardware or an OpenCV runtime.

| Reference | Engineering question for Halo |
| --- | --- |
| [MediaPipe](https://github.com/google-ai-edge/mediapipe) and [OpenCV Zoo hand pose](https://github.com/opencv/opencv_zoo/blob/main/models/handpose_estimation_mediapipe/README.md) | How can one camera feed supply hand landmarks to multiple tools? |
| [Fingerpose](https://github.com/andypotato/fingerpose) and [kinivi hand recognition](https://github.com/kinivi/hand-gesture-recognition-mediapipe) | Which signs need finger geometry, and which motions need a recent point history? |
| [Ultraleap](https://github.com/ultraleap/UnityPlugin) and [Mixed Reality Toolkit](https://github.com/microsoft/MixedRealityToolkit-Unity) | How should grabbing, hand loss and two-hand manipulation interact? |
| [pmndrs XR](https://github.com/pmndrs/xr) and [threejs hand tracking](https://github.com/collidingScopes/threejs-handtracking-101) | How can a user orbit a part with one pinch and transform the view with two? |
| [CVZone](https://github.com/cvzone/cvzone) and [gesture-controlled virtual mouse](https://github.com/Viral-Doshi/Gesture-Controlled-Virtual-Mouse) | How can camera input support hand controls, pointer smoothing and an explicit return to manual control? |

[Gesture engine](../src/gesture-engine.ts) · [Tools](../src/gesture-tools.tsx) · [Camera transforms](../src/orbit-gesture.ts) · [Windows adapter](../backend/gesture_control.py)

## Operating boundaries

- The timer and checklist live in the desktop view. Leaving for the benchmark lab, opening the routing lab or restarting can reset them. Closing the Mission Control panel keeps the timer running. Audible expiry requires an idle, listening assistant with voice output on.
- The step list is per session and can contain text from requests. Close the panel before screen sharing. The optional [MCP process](../desktop/mcp.mjs) describes features and returns proposals to the caller. It cannot run commands or put a proposal into the live approval queue.
- Privacy Shield uses app names and titles. It cannot identify every sensitive document. An active-window request checks the foreground after JARVIS hides and again after capture. A full-display request checks visible, non-minimized windows and can conservatively block other displays. Minimize private apps before sharing any screen content.
- File preview requires a native picker selection. The copy button writes a new sibling file. A spreadsheet exports values from its active sheet to CSV. Formatting, formulas and other sheets stay in the original. A line-filtered JSON copy is plain text. Workbook limits are 8 MiB input, 32 MiB expanded, 50,000 data rows, 1,024 columns and 300,000 cells.
- In camera mode, Windows, macros, pointer and presentation tools can affect the foreground application. Practice with Guide mode and disposable content. Snipping opens the Windows picker. The print simulator has no printer connection.
