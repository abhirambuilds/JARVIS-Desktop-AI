# JARVIS · Independent review of prompts 201–300

**Owner testing is appropriate. Full completion remains unverified.** The [original handoff](FEATURES-201-300-HANDOFF.md) lists 77 passed and 23 partial. Those labels mix demonstrations, helper tests and production behavior. This review distinguishes them and complements [the earlier review](INDEPENDENT-REVIEW-001-200.md).

## Final build 9c53746

- The production build passed in the isolated checkout and the main project. The test suites passed 221 JavaScript tests and 158 Python tests.
- The final desktop approval run passed the installed language probe, three interface languages, two native-script previews, mixed refusals, spoken correction, one simulated handoff, duplicate rejection and cancellation in Halo. An earlier run transcribed “Cancel” as “Cancelled” and left the card open. Both spellings are now covered.
- A separate desktop run passed Notes, Memory, Routines, Draft, offline games including a chess move, and Capsule. The tests used fixtures and action previews.
- The final unsigned package passed checksums for 195 files. Automatic approval review blocked starting its standalone demo. The earlier packaged demo for 42e21e8 passed. The final package's renderer and the main build matched after ignoring line endings and trailing whitespace.

## Checks on this Windows installation

| Range | Working evidence | Remaining gap |
|---|---|---|
| 201–210 | The desktop test opened Languages, fetched the local inventory, selected Telugu, Tamil and English, and verified each document locale. The handoff’s garbled Telugu and Tamil text was repaired. | The catalog covers part of the UI. Many individual panels and replies remain English. |
| 211–220 | Telugu and Tamil requests to open Calculator went through the desktop preview. The dispatcher accepts whole requests for specific apps, showing commands, scrolling, closing the last app and simpler explanations. Tests reject mixed refusals. | Native speech input, broad mixed-language conversations, multilingual dictation and free-form search have no equivalent live coverage. |
| 221–230 | The language panel now checks the local service when opened. Approval tests preserve quotes and non-English corrections. Both spellings of cancelled are recognized. | Both agents use English speech on this laptop. Pack discovery does not load a recognizer or synthesizer. |
| 231–240 | The orbital J now appears in the actual voice panel. Its state follows listening, processing, speaking and errors. Separate SVG identifiers keep multiple instances independent. | The frame-time controls in Showcase use entered values. There is no verified app-wide adaptive frame budget. |
| 241–260 | Motion and transcript helpers pass fixture tests. The voice mark respects the OS reduced-motion preference. | A source import check found no application callers for the stage tracker, action choreography, stream reveal, algebra steps or transcript diff modules. |
| 261–270 | The camera test switched all 13 Halo modes through synthetic speech. | It cannot validate actual finger tracking, calibration accuracy or the new spatial metrics helper on a physical camera. |
| 271–280 | The local vision model read a controlled diagram and answered a follow-up in the floating note. The UI Automation reader now initializes the worker thread, skips protected roots and hides password names, IDs, values and descendants. | The tested screen question used the existing image pipeline. A separate UI Automation endpoint exists. It is not integrated into every screen question. The extra privacy tests cover synthetic accessibility trees only. |
| 281–290 | Copilot policy tests cover synthetic inputs and blocked actions. A new test catches instructions in control labels. | No general cross-application operator was demonstrated. Receipt of a proposed step is insufficient evidence that a real application changed as intended. |
| 291–300 | The 11th studio is available. Its chart, before/after schedule and recorded workflow are explicitly labeled as examples. | Cross-app recording, recovery on real windows, multilingual voice and an owner-run acceptance session remain open. |

## Local inventory

| Capability | English | Telugu | Tamil |
|---|---|---|---|
| Interface switching | Tested | Tested | Tested |
| Typed Calculator preview | Tested | Tested | Tested |
| Local speech input | Available | Missing | Missing |
| Local speech output | Available | Missing | Missing |
| OCR | Available | Missing | Missing |

The local inventory checks files and Windows providers. A different machine may report different results. No language models were downloaded and no messages were sent. The release package is unsigned and requires the existing local runtime.

## Short owner check

1. Open Languages and switch among the three interface languages. Verify that the status reflects your installed packs.
2. In the command box, try **కాలిక్యులేటర్ తెరువు** and **கால்குலேட்டரைத் திற**. Both should open Calculator. Try **కమాండ్లు చూపించు** and **கட்டளைகளைக் காட்டு** to open the guide.
3. In Halo with the camera enabled, say “Air canvas”, “Air keyboard”, “Model gestures” and “Desk gestures”. Check actual hand tracking in each mode and switch the camera off.
4. Ask about a non-sensitive diagram on your screen. Verify the first answer, ask a follow-up, and interrupt it. Approve no action based on a screenshot alone.
5. On a dummy draft, say “Cancel”. The review card should disappear. Repeating “yes” after cancellation must have no effect.

The transcript and screen tests are deterministic fixtures where possible. The speech decoder and generative model can produce different outputs on different runs. The three-second goal for local generated answers remains open.
