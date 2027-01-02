# Feature Sources & License Adoption Record (`101–200`)

All implementations in `src/studios/` and `backend/` are **original TypeScript/Python code** written on JARVIS's existing stack (`react`, `three`, `lucide-react`, Python stdlib/installed packages). Zero upstream source files or restricted model weights are copied into Git.

| Batch / IDs | Upstream Reference | License Checked | Reuse Policy | Original Implementation | Verification |
| --- | --- | --- | --- | --- | --- |
| 1 (`101–110`) | [WhisperX](https://github.com/m-bain/whisperX) | BSD-2-Clause (optional Pyannote/alignment weights separate) | Concept only | `src/studios/lectures/engine.ts` | `tests/batch11-lectures.test.mjs` |
| 1 (`103`) | [Slides Extractor](https://github.com/kagiorgos/slides-extractor) | No explicit license | Concept only — **zero code copied** | `src/studios/lectures/engine.ts` (`detectSlideChanges`) | `tests/batch11-lectures.test.mjs` |
| 1 (`104–106`) | [LectureLens](https://github.com/Huyhoclaptrinh/lecturelens) | No explicit license | Concept only — **zero code copied** | `src/studios/lectures/engine.ts` | `tests/batch11-lectures.test.mjs` |
| 1 (`107`) | [Argos Translate](https://github.com/argosopentech/argos-translate) | MIT / CC0 | Optional offline language-pack pattern (missing-model safe fallback) | `src/studios/lectures/engine.ts` (`pairCaptions`) | `tests/batch11-lectures.test.mjs` |
