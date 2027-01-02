# Feature Sources & License Adoption Record (`101–200`)

All implementations in `src/studios/` and `backend/` are **original TypeScript/Python code** written on JARVIS's existing stack (`react`, `three`, `lucide-react`, Python stdlib/installed packages). Zero upstream source files or restricted model weights are copied into Git.

| Batch / IDs | Upstream Reference | License Checked | Reuse Policy | Original Implementation | Verification |
| --- | --- | --- | --- | --- | --- |
| 1 (`101–110`) | [WhisperX](https://github.com/m-bain/whisperX) | BSD-2-Clause (optional Pyannote/alignment weights separate) | Concept only | `src/studios/lectures/engine.ts` | `tests/batch11-lectures.test.mjs` |
| 1 (`103`) | [Slides Extractor](https://github.com/kagiorgos/slides-extractor) | No explicit license | Concept only — **zero code copied** | `src/studios/lectures/engine.ts` (`detectSlideChanges`) | `tests/batch11-lectures.test.mjs` |
| 1 (`104–106`) | [LectureLens](https://github.com/Huyhoclaptrinh/lecturelens) | No explicit license | Concept only — **zero code copied** | `src/studios/lectures/engine.ts` | `tests/batch11-lectures.test.mjs` |
| 1 (`107`) | [Argos Translate](https://github.com/argosopentech/argos-translate) | MIT / CC0 | Optional offline language-pack pattern (missing-model safe fallback) | `src/studios/lectures/engine.ts` (`pairCaptions`) | `tests/batch11-lectures.test.mjs` |
| 2 (`111–120`) | [Citation.js](https://github.com/citation-js/citation-js) | MIT | Concept / formatting rules only | `src/studios/research/engine.ts` | `tests/batch12-research.test.mjs` |
| 2 (`113`) | [Local Citation Network](https://github.com/LocalCitationNetwork/LocalCitationNetwork.github.io) | GPL-3.0 | Concept only — **zero GPL code copied** | `src/studios/research/engine.ts` (`buildCitationTree`) | `tests/batch12-research.test.mjs` |
| 3 (`121–130`) | [CircuitJS](https://github.com/pfalstad/circuitjs1) / [PhET Energy Skate Park](https://github.com/phetsims/energy-skate-park) / SciPy docs | GPL-2.0 / GPL-3.0 / BSD-3 | Concepts & standard math formulas only — **zero GPL code copied** | `src/studios/englab/engine.ts` | `tests/batch13-englab.test.mjs` |
| 4 (`131–140`) | [Logisim-evolution](https://github.com/logisim-evolution/logisim-evolution) / [Ripes](https://github.com/mortbopet/Ripes) / [Algorithm Visualizer](https://github.com/algorithm-visualizer/algorithm-visualizer) | GPL-3.0 / MIT / MIT | Concepts only — **zero GPL code copied** | `src/studios/logic/engine.ts` | `tests/batch14-logic.test.mjs` |
| 5 (`141–150`) | PowerToys Crop & Lock / Screen Ruler / [QuickLook](https://github.com/QL-Win/QuickLook) / [espanso](https://github.com/espanso/espanso) / [Tab Stash](https://github.com/josh-berry/tab-stash) | MIT / GPL-3.0 / GPL-3.0 / MPL-2.0 | Concepts only — **zero copyleft code copied** | `src/studios/tools/engine.ts` | `tests/batch15-tools.test.mjs` |
