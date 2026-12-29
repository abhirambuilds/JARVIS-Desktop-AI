# Phase 20 · Windows candidate RC2

This is a local unsigned test build. It has no public release, automatic updater or bundled Ollama model. It includes Electron and its license files. Runtime code lives in the selected package directory. The separate per-user Python environment is versioned. The application still reuses the existing local speech assets, model cache and normal application profile.

## Reproduce from the repository

Use Windows x64, Node 24, Python 3.13 x64 and PowerShell. Use a fresh output directory. Building refuses to delete or overwrite an existing directory. The presentation generator is a build dependency only.

```powershell
npm.cmd ci
npm.cmd run build
$runtime = Join-Path $env:LOCALAPPDATA 'Jarvis\runtime\0.1.0-rc2'
py -3.13 -m venv $runtime
$python = Join-Path $runtime 'Scripts\python.exe'
& $python -m pip install -r requirements.lock -r scripts/demo-requirements.lock
& $python -m pip check
$folder = Join-Path $env:LOCALAPPDATA 'Jarvis\rc\JARVIS RC2'
& ./scripts/build_rc.ps1 -OutputDir $folder
& ./scripts/verify_rc.ps1 -Folder $folder
```

The checksums detect file changes. An unsigned manifest cannot establish publisher identity. Model weights and credentials are outside the package. The demo generator writes fictional contacts and inbox, a closed cube mesh, an expense tracker fixture, a PDF and a PPTX. The launcher demonstrates the two documents and offline chess. It uses synthetic device input and disables external actions. Review any additional demo scenarios manually.

## Clean-machine acceptance

1. Copy the candidate to a new Windows account without a checkout or Node. Validate the files with the included verifier. Install Python 3.13 x64 with its launcher and run Setup runtime.cmd. A connection is required for uncached dependencies and voice assets.
2. Start Show demo.cmd. Expect a DEMO label, both document formats and the chessboard. The demo exits. Check the real app separately with Start JARVIS.cmd.
3. For local reasoning and image reading install Ollama and fetch `qwen3:4b` and `qwen3-vl:2b`. Test offline fallback, microphone and camera permission denial. Keep Groq optional.
4. Test opt-in sign-in, voice wake, startup animation and tray quit. Disable the login item before moving or retiring a package. Use separate folders for upgrades. Keep user data until explicitly erased.
5. Verify references and notices before distribution. Signing, clean-machine testing, timed walkthroughs, a recording and publication remain pending.

See [acceptance notes](ANTIGRAVITY-FINAL-HANDOFF.md).
