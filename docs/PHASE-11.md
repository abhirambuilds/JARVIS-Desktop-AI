# Phase 11 · PDF and PowerPoint reading desk

**Status:** Implemented and automatically verified; owner real-document and laptop review pending.

## Summary of implemented behavior

- **11.01 Shared document session (`src/doc-session.ts`):** `DocumentSessionManager` tracks stable `sourceId` (`doc-<sha[:12]>-<grant[:6]>`), revision, page/slide index, zoom, rotation, selection bounds, selection undo stack, bookmarks, back navigation stack, citation jumps, and duplicate-filename breadcrumb disambiguation.
- **11.02 Native picker & opaque read-only grants (`desktop/main.cjs`, `desktop/preload.cjs`, `backend/doc_store.py`, `backend/server.py`):** Native Electron file dialog (`doc-pick`) HMAC-signs the picked path with `pickerKey` and calls `/docs/open`; the renderer receives only an opaque UUID `grantId`. Enforces `%PDF-`, `PK\x03\x04`, and legacy OLE `.ppt` magic bytes, 50 MiB / 300-page caps, encryption/corrupt/deleted checks, and read-only access without executing macros or fetching linked assets.
- **11.03 Local PDF viewer (`src/pdf-viewer.tsx`, `scripts/prepare_pdf.cjs`):** Uses bundled `pdfjs-dist@6.5.438` worker (`public/local-media/pdf/pdf.worker.min.mjs`, copied on `prebuild`, ignored by Git), HiDPI canvas rendering, selectable text layer mapped across zoom/DPI, thumbnails, fit-width, zoom, rotation, search, and `cleanup()` on unmount.
- **11.04 PPTX parser (`backend/pptx_reader.py`):** Pure-Python OOXML reader with zip-bomb caps, DTD/ENTITY rejection, path-traversal protection, macro detection (never executed), slide ordering from `presentation.xml`, slide IDs, hidden flags, headings, shapes, text runs, tables, image relationships, speaker notes, normalized bounds `[0..1]`, and flags for charts/SmartArt/OLE/media.
- **11.05 Converter fallback (`backend/doc_convert.py`):** Uses installed LibreOffice (`soffice`) in an isolated temp directory when available; provides explicit PowerPoint export guidance when unavailable. **Current laptop status:** LibreOffice is not installed, so legacy `.ppt` files cleanly display PowerPoint export instructions.
- **11.06 OCR, vision & symbol correction (`src/study-reader.tsx`, `src/study-checks.ts`):** Image-only PDF pages pass through local Windows OCR (`window.jarvis.readCrop`); slide images pass through local `/study/diagram`. Adds symbol insertion bar (`μ Ω − ² ³ ₀ ₁ Δ π ≈`) and tightened `studyWarnings()` to flag double-space dropped minus signs (`=  5`) alongside dashes, `O` vs `Ω`/`0`, `u` vs `μ`, lost superscripts, and missing units.
- **11.07 Side-by-side reader & tutor (`src/study-reader.tsx`, `src/study-reader.css`):** Resizable split pane, source breadcrumb, previous/next line context, bookmarks, undo selection, back navigation, figure caption, and streaming local tutor (`mode: 'study', offline: true`).
- **11.08 Voice navigation (`src/doc-voice.ts`):** Supports `open notes`, `page six`, `next slide`, `previous slide`, `find <term>`, `second occurrence`, `explain this line`, `read aloud`, `stop`, `repeat`, `zoom in/out/fit`, `previous source`, `bookmark`, `undo selection`, and `close notes`, asking for clarification when multiple occurrences match.
- **11.09 Entry points & lifecycle (`src/reveal.tsx`, `src/capsule.tsx`, `src/desk-commands.ts`, `src/command-guide.tsx`, `backend/server.py`):** Added `Notes` entry points in Normal mode, Floating Capsule drawer, quick commands (`open notes`, `reading desk`, `close notes`), and command guide entries. Closes on `Escape` and cancels pending OCR/tutor work on unmount.
- **11.10 Selection fixtures (`tests/fixtures/phase11-selections.json`, `tests/phase11.test.mjs`, `tests/test_phase11_docs.py`, `tests/reader-smoke.cjs`):** 20 labeled fixtures across native PDF text, PPTX slides, duplicate equations/terms/symbols, OCR scans, lost exponents, dropped minus signs, columns, tables, diagrams, speaker notes, hidden slides, and missing terms.

## Dependencies and licenses

| Package | Version | License | Purpose |
| --- | --- | --- | --- |
| `pypdf` (Python venv) | `7.4.2` | BSD-3-Clause | PDF inspection, page counting, encryption check, text metadata |
| `pdfjs-dist` (npm) | `6.5.438` | Apache-2.0 | Local worker PDF rendering and selectable text layer |

## Verification results

All checks run on Windows PowerShell 5.1 with `ELECTRON_RUN_AS_NODE` and `JARVIS_LIVE_GROQ` cleared:

| Command | Result |
| --- | --- |
| `npm.cmd test` | **132/132 PASS** (2.99 s), including `PHASE11_SELECTIONS=20/20 UNCERTAIN=4/4` |
| `npm.cmd run build` | **PASS** (835 ms), `tsc --noEmit` + `vite build`, `pdf.worker.min.mjs` copied via `prebuild` |
| `python -m unittest discover -s tests` | **108/108 PASS** (18.11 s), including OOXML/doc-store/grant/corruption tests |
| `python -m pip check` | **PASS** (`No broken requirements found.`) |
| `./tests/ocr-scenes.ps1` | **PASS** (`Local OCR exact matches 20/20`) |
| `JARVIS_READER_ONLY=1 npm.cmd run smoke` | **PASS** (Normal + Capsule entry, centered hit-test, bounds, `Esc` close; screenshot `tmp/reader-smoke.png` inspected) |

## Limitations & remaining blockers

- **LibreOffice absent:** Legacy `.ppt` automatic conversion is unavailable on this machine; users receive clear PowerPoint export-to-PPTX guidance.
- **Native dialog picker & real PDF/PPTX files:** Automated tests verify HMAC tickets, document parsing, and UI smoke checks using synthetic fixtures; testing with real multi-page scanned lecture PDFs and embedded SmartArt PPTX decks remains an owner test.
- **Live voice + gesture scrolling in reader:** Voice commands are unit-tested and wired through `voice.studyInput`; real microphone recognition and webcam-driven scrolling inside the open reader require an owner trial.

## Owner quick test

1. Launch `Start JARVIS.cmd`, skip opening or wait for Normal mode, and click **Notes** (or say **“Open notes”**).
2. Click **Open PDF / PPTX** and pick two lecture files (try two same-named copies from different folders to verify the short source ID in the breadcrumb).
3. Test **Find**, **Page 2**, **Bookmark**, **OCR** on a scanned page, and verify symbol warnings pause on uncertain tokens (`Ω`, `μ`, `−`).
4. Open **Capsule** → expand → **Notes** to confirm the alternate entry point, then press **Esc** or say **“Close notes”**.


## Independent follow-up

Fixed forbidden reader requests by using authenticated POST. Reopening identical content preserves source identity while replacing the grant. Changes to the underlying PDF invalidate access. Converted presentations now serve the rendered PDF. The reader smoke opens generated PDF and PPTX fixtures and checks that changing slides clears stale evidence. Complex slide fidelity, real scans and gesture pointing still need owner validation.
