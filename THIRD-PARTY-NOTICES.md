# Third-Party Notices & Dependency Licenses

This local-first desktop assistant bundles or references open-source packages under their respective licenses. Models and installers are kept outside Git.

| Component | License | Role |
| --- | --- | --- |
| `electron` | MIT | Windows desktop shell, IPC isolation, tray, DPAPI `safeStorage` |
| `react`, `react-dom` | MIT | Renderer UI |
| `@fontsource/noto-sans-telugu`, `@fontsource/noto-sans-tamil` | SIL OFL-1.1 | Bundled Telugu (`తెలుగు`) & Tamil (`தமிழ்`) UI fonts |
| `vite` | MIT | Build tooling & dev bundler |
| `three` | MIT | Orbital opening, Entity shader, 3D model inspection |
| `lucide-react` | ISC | Interface icons |
| `pdfjs-dist` (`6.5.438`) | Apache-2.0 | Local worker PDF rendering & selectable text layer |
| `pypdf` (`7.4.2`) | BSD-3-Clause | PDF inspection, page counting, encryption check |
| `fastapi`, `uvicorn`, `pydantic`, `httpx` | MIT / BSD-3 | Authenticated loopback local service |
| `psutil`, `numpy`, `openpyxl` | BSD-3 / MIT | System telemetry, math, safe read-only office preview |
| `Sukeesh/Jarvis` unit table excerpt | MIT | Length/speed conversion factors (`public/Sukeesh-Jarvis-LICENSE.txt`) |
| `faster-whisper`, `Silero VAD`, `Parakeet CTC` | MIT / Apache-2.0 | Local offline speech detection and STT (downloaded via setup) |
| `kokoro-onnx` / Kokoro v1.0 | MIT (wrapper) / Apache-2.0 (model & voices) | Local offline TTS (downloaded via setup; transitive `espeak-ng`/`phonemizer` dependencies carry **GPL-3.0** — keep outside bundled closed redistribution and review before public binary release) |
| `Ollama` / `Qwen3` (`qwen3:4b`, `qwen3-vl:2b`) | MIT / Apache-2.0 | Local offline text and vision inference (installed separately) |

Optional Groq cloud routing requires an explicit user-provided key stored outside the repository and explicit per-request sharing approval.


## RC2 packaging

The package includes the Electron distribution license and Chromium notices under `runtime`. PDF generation uses pypdf (BSD-3-Clause). Demo slides use python-pptx (MIT) at build time. The separate build dependency list is in `scripts/demo-requirements.lock`. The runtime installer retrieves Python packages from the locked list. Keep package notices with the local build. Redistribution of packaged fonts, models and assets still needs review before publication.
