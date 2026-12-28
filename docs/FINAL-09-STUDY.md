# FINAL-09 · Phase 10 Screen Study, OCR & Local Vision

## Inspection & Changes

- Audited `src/screen-study.tsx`, `src/study-target.ts`, `src/study-checks.ts`, `src/crop.ts`, `desktop/study.cjs`, `backend/selection.py`, `backend/study_vision.py`, `scripts/read_crop.ps1`, `tests/study-smoke.cjs`, `tests/study-target.test.mjs`, and `tests/fixtures/study-scenes.json`.
- Confirmed `ollama list` already contains **`qwen3-vl:2b`** (`1.9 GB`) and **`qwen3:4b`** (`2.5 GB`); no duplicate pull was started.
- **`backend/study_vision.py` — Fixed mid-sentence truncation**: Live `qwen3-vl:2b` smoke returned an accurate diagram reading clipped at `num_predict: 160` (`"...no quantities, units, or unclear"`). Raised `num_predict` to `240` and requested `"one or two complete plain sentences under 300 characters"`. Re-verified during the Assignment 10 RC `STUDY` smoke.
- Preserved Windows OCR (`scripts/read_crop.ps1`), click-to-select (`lineAtPoint`), keyword disambiguation (`locateLine`), `Ctrl+Shift+U` accessible text/context extraction (`backend/selection.py`), untrusted-source quoting (`studyPrompt`), and user-verified diagram suggestions before enabling `Ask local tutor`.

## Separate Evaluation Metrics

| Dimension | Score / Result | Source |
| --- | --- | --- |
| **Target location** (target ≥ 18/20) | **19 / 20** text targets located (S12 is deliberately text-free and correctly refuses guessing) | `tests/study-target.test.mjs` |
| **Windows OCR exact text accuracy** | **20 / 20** exact matches on generated text crops | `tests/ocr-scenes.ps1` |
| **Uncertainty / clarification checks** | **20 / 20** polarity match on `tests/fixtures/study-scenes.json` + `8 / 8` unit tests | `tests/study-checks.test.mjs`, `tests/study-target.test.mjs` |
| **Local diagram description (`qwen3-vl:2b`)** | Accurately identified both `INPUT`/`OUTPUT` rectangular boxes and directed arrow; requires user verification before unlocking tutor | `STUDY` Electron smoke (`JARVIS_TEST_VISION=1`), `tmp/study-vision.png` |
| **Local tutor explanation (`qwen3:4b`)** | Correctly refused to invent missing voltage for `"Find current through 34 ohms"` (`tmp/selection.png`) | `WORKSPACE` Electron smoke |
| **Accessible selection & API validation** | **8 / 8** Python tests (`0.061 s`): password controls rejected, oversized/multi-select rejected, invalid PNG bytes rejected | `tests.test_selection`, `tests.test_review_routes` |

## Scope Boundaries

- No PDF/PowerPoint reading desk or Phase 11 work started.
- All screen captures, crops, OCR, vision descriptions, and tutor calls stay strictly local.
