# Phase 05 Halo Desk & Desktop Commands (`GEMINI-04-HALO`)

## Scope & Preserved Work

All prior speech (Assignment 1), intelligence/clock (Assignment 2), lifecycle (Assignment 3), and Codex changes were preserved. No Phase 06 features were started, no real messages/emails/prompts were sent, no shell execution or force-killing was introduced, and nothing was committed or pushed.

## Halo Desk Experience (Clean Mirrored Camera, Zero 3D Models)

Confirmed zero 3D models, rotating objects, model libraries, floating demo objects, or stale model commands remain in [halo.tsx](../src/halo.tsx), [halo.css](../src/halo.css), [desk-commands.ts](../src/desk-commands.ts), or [command-guide.tsx](../src/command-guide.tsx).

### Improvements Made
- **[halo.tsx](../src/halo.tsx)**
  - **Auto-fading transient feedback:** `camera-reply` now automatically hides `4.5 s` after a non-error reply finishes (stays visible during `speaking`/`processing` and for active errors) so the camera feed stays unobstructed.
  - **Clearer camera-failure fallbacks:** Distinguishes `NotAllowedError` (`"Camera permission denied"`), `NotFoundError` (`"No camera detected"`), `NotReadableError`/`TrackStartError` (`"Camera is in use by another app"`), and generic failures, applying `.halo-fallback` styling.
  - Preserved continuous listening, auto-hiding controls (`2.4 s`), `"Hide preview"` / `"Show preview"` (keeps camera live), `"Retry camera"`, `"Camera off"` / `"Normal mode"` (completely releases camera tracks), and `"Show commands"`.
- **[halo.css](../src/halo.css)**
  - Added `.halo-fallback` ambient radial gradient matching the JARVIS palette when no camera feed is live.
  - Fixed vertical+horizontal centering of `.camera-note` (`top: 50%; translate: -50% -50%`) and added subtle `backdrop-filter: blur(...)` to transient overlays.
- **[command-guide.tsx](../src/command-guide.tsx)**
  - Updated the Media section to include newly supported natural volume/media phrases (`Increase volume`, `Decrease volume`, `Mute audio`) while keeping the app list dynamically driven by `/voice/targets` and free of stale 3D/model commands.

## Desktop & Media Command Improvements

- **[desktop_actions.py](../backend/desktop_actions.py)**
  - Added Office short aliases: `ms word`, `ms excel`, `ms powerpoint`, `ms paint`.
  - Added `"bring back"` alongside `"bring up"` in `LAUNCH`.
  - Stripped polite prefix/suffix (`can/could/would you`, `please`) before multi-app `batch` parsing and added `maximize` to batch verbs (`"Please open Calculator and Notepad"`, `"Maximize Calculator and Notepad"`).
  - Switched media check to `MEDIA_ALIASES`.
- **[windows_control.py](../backend/windows_control.py)**
  - Added `"spotify": {"spotify.exe"}` to `PROCESSES` so close/focus/minimize also works if the Spotify desktop app is open (with browser fallback preserved).
  - Added `MEDIA_ALIASES` for natural volume/playback control: `increase volume`, `turn up (the) volume`, `raise volume`, `volume higher`, `louder`, `decrease volume`, `turn down (the) volume`, `lower volume`, `volume lower`, `quieter`, `mute/unmute (audio/sound/system)`, `resume music`, `pause`, `play`, `next song`, `skip track/song`, `previous song`, `last track/song`.
  - Preserved all safety guarantees: graceful `WM_CLOSE` only (never force-kills or discards unsaved work), multi-window ambiguity prompt, exact host check (`at_site`) for selected browser tabs, `shell=False`, and stripped `GROQ_API_KEY`/`JARVIS_PARENT`.
- **[server.py](../backend/server.py)**
  - Expanded `quick_command()` to cover the new natural volume/media phrases for fast local recognition.
- **Tests:** Extended [tests/desk.test.mjs](../tests/desk.test.mjs) (asserts `"show me all available commands"` and verifies stale 3D commands return `undefined`) and [tests/test_desktop_actions.py](../tests/test_desktop_actions.py) (natural variations, `MS` Office aliases, Spotify/Gemini/GitHub/LinkedIn/Drive/Maps, YouTube search, polite/maximize batch, media aliases).

## Verification Results

All Electron smoke tests ran with simulated camera/microphone (`use-fake-device-for-media-stream`) and `ELECTRON_RUN_AS_NODE` cleared locally:

- `npm run build` (`tsc --noEmit && vite build`): **passed** (`602 ms`).
- `npm test`: **37 / 37 passed** (`380 ms`).
- Python unittest suite (`test_*.py`): **32 / 32 passed** (`14.93 s`).
- **Halo Desk smoke** (`JARVIS_HALO_ONLY=1 electron . --smoke`): **passed** (`HALO_EXIT=0`)
  - Verified clean mirrored camera feed (zero `<canvas>`, `.halo-model`, `.halo-scene`), `"Hide preview"` / `"Show preview"` keeping camera live, `"Show commands"` / `"Show app commands"` / `"Hide commands"`, `"Normal mode"` ending camera tracks, simulated WhatsApp launch (**Text 334 ms / Speech began 377 ms**), named stop interruption (**Text 334 ms**), model-abort cancellation, background standby, tray wake with opening audio, and `"Skip opening"`.
- **Normal voice smoke** (`JARVIS_VOICE_ONLY=1 electron . --smoke`): **passed** (`VOICE_EXIT=0`)
  - Verified date test (`Today is Monday, December 28, 2026.`), study picker preview, spoken launch and search, both agents, wake/clap gates, signature commands, named interruption, live local Qwen3 answer (**Text 1825 ms / Speech began in 3109 ms**), sleep, mute, and shortcut.

### Visual Inspection
- `tmp/halo.png`: Unobstructed full-viewport mirrored simulated camera feed with no permanent overlays, panels, or 3D objects.
- `tmp/guide.png`: Clean cinematic voice reference dialog over the blurred camera feed; no stale 3D/model commands.

## Remaining Limitations
- Browser-tab control (`close`/`focus` on Gmail, YouTube, Spotify web, etc.) inspects only the **currently selected** tab in Chrome/Edge via English UI Automation control names.
- Live Windows app launching and real webcam framing/lighting require interactive manual checks during your normal session (automated tests used previews, mocks, and Chromium's simulated camera).
- `"Spotify"` desktop window control was added to `PROCESSES` without a live Spotify app fixture; behavior was verified structurally and via preview tests.
