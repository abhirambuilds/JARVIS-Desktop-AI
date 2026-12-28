# Phase 05 Lifecycle Reliability (`GEMINI-03-LIFECYCLE`)

## Scope & Preserved Work

All prior speech (Assignment 1), intelligence/clock (Assignment 2), and existing Codex changes were preserved. No Windows startup settings were modified, no restart/sign-out was performed, no real microphone/webcam was accessed, no Phase 06 work was started, and nothing was committed or pushed.

## Lifecycle Audit & Fixes Applied

- **[desktop/main.cjs](../desktop/main.cjs)**
  - **Quit / close-from-Routing-or-Lab race fixed:** Previously `before-quit` returned early without setting `quitting = true` when the backend had already exited, causing `win.on('close')` to intercept closing with `'background'` instead of exiting. Now `before-quit` always sets `quitting = true`, clears `focusTimer`, destroys `tray` (no ghost tray icon), and issues `/shutdown` with a `4 s` `backend.kill()` fallback and `6.5 s` hard exit cap so no orphaned Python backend lingers.
  - **Backend startup race fixed:** Guarded `startService()` with a `settled` flag and closed its `readline` interface on resolve/error/exit/timeout (killing the spawned process on timeout) so an early exit cannot trigger duplicate `fail()` dialogs.
  - **Login-item null-safety:** Guarded `(settings.launchItems ?? []).some(... && item.args?.[0] === root)` in `loginEnabled()` (read-only check; never modifies registration during normal runs).
- **[src/reveal.tsx](../src/reveal.tsx)**
  - **Reduced-motion respected on wake and hands-free arm:** `ui.current('wake')` and `arm(background)` now check `reduced` / `reducedRef.current` (avoiding a stale closure inside the mount-only `useEffect`) before starting the `11.8 s` opening animation and audio.
  - **Clean cleanup on re-arm:** `arm()` now also stops any active sample tone (`stopTone()`, `setPlaying(false)`) before hiding or re-arming.
- **[src/voice.ts](../src/voice.ts)**
  - **Explicit Windows shutdown guard:** Added a clear local reply refusing OS-level requests (`"shut down windows"`, `"power off my pc"`, `"restart computer"`, `"reboot laptop"`) and reminding the user to say `"Jarvis switch off"` to exit JARVIS.

## Verified Existing Lifecycle Guarantees (Preserved)

- **Single-instance & single-backend lock:** `app.requestSingleInstanceLock()` exits secondary launches cleanly and forwards `arm` (`--standby`), `listen` (`--hands-free`), or `show` (normal) to the existing window via `pendingLaunch` until `deskReady` fires.
- **Background CPU/GPU reduction:** When `hidden === true`, `Reveal` renders `<div data-standby={voiceStatus.stage}/>`, unmounting `<ParticleField>` (WebGL canvas) and `<HaloDesk>` (`<video>` camera feed released in effect cleanup) and pausing opening audio.
- **Cinematic Earth opening & sound:** Plays on hands-free cold start (`arm(false)`) and on wake from the hidden tray (`reopen` / `wake`), with `"Skip opening"` wired through `deskAction` → `finishOpening()`.
- **Window foregrounding:** `foreground()` restores minimized windows, temporarily raises `alwaysOnTop` for `650 ms`, calls `show()`, `moveTop()`, and `focus()`.
- **Close behavior:** Closing hands-free window with active mic sends `'background'` → hides to tray and sleeps to wake-only standby (releasing camera). Closing from Routing or Performance Lab calls `window.jarvis.quit()` cleanly.
- **Mute, sleep, quit:** `mute()` aborts setup, stops all `MediaStream` tracks, closes `AudioContext`, and clears timers. `sleep()` returns to standby. `"Jarvis switch off"` / `"Friday switch off"` calls `mute()` and `window.jarvis.quit()`.
- **Device disconnect & permission recovery:** `track.onended` calls `mute()` and reports `'The microphone disconnected.'`; if hidden in standby with an error, `Reveal` automatically resurfaces the window. `HaloDesk` releases tracks on unmount/disconnect and offers retry/normal mode.
- **Launchers:** [Start JARVIS.cmd](../Start%20JARVIS.cmd) and [Start Hands-Free.cmd](../Start%20Hands-Free.cmd) both validate venv, Electron, and `dist/index.html` cleanly.

## Verification Results

All tests ran with simulated media devices (`use-fake-device-for-media-stream`) and `ELECTRON_RUN_AS_NODE` cleared locally:

- `npm run build` (`tsc --noEmit && vite build`): **passed** (`586 ms`).
- `npm test`: **37 / 37 passed** (`180 ms`).
- **Cold standby smoke** (`electron . --smoke --standby`): **passed** (`STANDBY_EXIT=0`) — hidden cold start, tray creation, zero `<video>`/camera, reveal, and mute verified.
- **Cold hands-free smoke** (`electron . --smoke --hands-free`): **passed** (`HANDS_FREE_EXIT=0`) — visible launch, cinematic opening audio playing (`currentTime > 0.05`), listening state, and mute verified.
- **Halo Desk smoke** (`JARVIS_HALO_ONLY=1 electron . --smoke`): **passed** (`HALO_EXIT=0`) — wake from tray, camera lifecycle, command guide, background mode, and measured timings:
  - End of speech to simulated WhatsApp launch: **Text 317 ms**
  - WhatsApp audio: **Speech began in 346 ms**
  - End of stop command to interruption: **Text 317 ms**
- **Startup registration check (read-only):** `HKCU:\Software\Microsoft\Windows\CurrentVersion\Run` has **`MATCH_COUNT=1`**:
  - `JARVIS Hands Free => "<project folder>\node_modules\electron\dist\electron.exe" "<project folder>" --standby` (no duplicate entries; not modified).

## Remaining Notes & Limitations
- Unattended smoke tests cannot prove Windows OS-level foreground-stealing behavior across arbitrary third-party fullscreen apps or a real post-reboot sign-in sequence; those remain manual user checks on the next normal session.
- `backgroundThrottling: false` is intentionally kept so background `AudioWorklet` timers stay responsive while hidden; WebGL and camera are unmounted while hidden to keep idle GPU/CPU low.
- Tray menu checkbox `checked` is computed when the tray is created; if changed outside the app via Windows Settings, it refreshes on the next tray creation.
