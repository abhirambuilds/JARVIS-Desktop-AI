# JARVIS and FRIDAY on Windows

## Try one short session

1. Quit any older tray instance and launch the updated desktop. Say “Wake up Jarvis” and “What time is it?”
2. Ask “Why does the moon have phases?” Say “Jarvis, stop” during the answer. Verify that the next phrase stays silent and the assistant returns to listening.
3. Say “Wake up Friday”, then “Remind me in twenty seconds to stretch”. Keep JARVIS focused. Open Mission Control and say “Dismiss reminder one” when it fires.
4. Try “Start stopwatch”, “Lap”, “Pause stopwatch”, “Resume stopwatch” and “Reset stopwatch”. Ask “What time is it in London?”
5. Try “Add task check the circuit”, “List my tasks”, “Complete task one” and “Reopen task one”.
6. In Halo Desk, activate the camera and switch from “Air canvas” to “Air mouse” to “Desk gestures”. Use a disposable window and turn the camera off afterwards.
7. Ask for “Response times”. Compare the median and P95 over up to 20 recent samples. Repeat with both voices, your usual microphone and background noise.

The desktop session holds up to 12 reminders, each between one second and 24 hours, and 20 stopwatch laps. Restarting or leaving the desktop for a lab can reset them. Closing Mission Control keeps the session alive. The spoken alert needs focus, listening mode and voice output. It omits the label. Explicitly asking to list reminders reads labels aloud. Reminder text never runs as a command.

## What informed the design

This is a targeted review. The public listings for a [LiveKit JARVIS tutorial](https://www.youtube.com/watch?v=Fhm8goKN6rM) and an [Ultron demo](https://www.youtube.com/watch?v=Tp5KDFkxK20) helped identify projects. Demo descriptions cannot establish hardware, editing, network conditions or end-to-end response times. The changes below use original implementation code with the existing local dependencies.

| Reference | What we learned and used |
| --- | --- |
| [Ultron](https://github.com/IamWedie/ultron) | Its live Gemini connection illustrates two-way audio. Here, the microphone stays available for local interruption during playback. No new cloud microphone provider was added. |
| [Windows Jarvis](https://github.com/Nethran76/Jarvis) and [stevensaint/jarvis](https://github.com/stevensaint/jarvis) | Everyday utilities, local wake and dictation informed the session tools and the separation between commands and draft content. |
| [RealtimeSTT](https://github.com/KoljaB/RealtimeSTT/blob/master/RealtimeSTT/audio_recorder.py) and [RealtimeVoiceChat](https://github.com/KoljaB/RealtimeVoiceChat/blob/main/code/transcribe.py) | Start provisional transcription during the quiet tail of a phrase. Discard it if speech resumes. |
| [Pipecat VAD](https://github.com/pipecat-ai/pipecat/blob/main/src/pipecat/audio/vad/vad_analyzer.py) and [LiveKit turn tuning](https://docs.livekit.io/agents/logic/turns/tuning/) | Distinguish silence detection, end of turn and interruption. Start recognition early, keep execution behind the final endpoint and preserve confirmation. |
| [RealtimeTTS](https://github.com/KoljaB/RealtimeTTS/blob/master/RealtimeTTS/text_to_stream.py) and [stream2sentence](https://github.com/KoljaB/stream2sentence/blob/master/stream2sentence/stream2sentence.py) | Release a stable first phrase, then buffer subsequent phrases. A shared Web Audio clock schedules the next decoded phrase directly after the previous one. |

## What the timings mean

Run `scripts/voice_benchmark.py` with the configured project Python environment after setup. It generates six phrases per voice, posts twelve synthetic clips to the local speech endpoint, then renders each response four times across both voices. No physical microphone, app actions or remote model calls are involved.

| Median time in milliseconds on this laptop | Earlier checkout | Upgraded session |
| --- | ---: | ---: |
| Recognition across 12 synthetic clips | 117 | 54.5 |
| Render “Opening Calculator.” | 2.5 | 1 |
| Render “Closing Notepad.” | 677 | 4.5 |
| Render “Searching YouTube.” | 704.5 | 4.5 |
| Render uncached 13-word capacitor explanation | 2379 | 1230.5 |

The two newly cached responses avoid repeated synthesis at normal speed. The uncached and recognition measurements vary with CPU load. This benchmark bypasses the live silence detector, so it cannot measure the benefit of provisional recognition. It also excludes model generation, playback and device latency. Recognition can change individual words. Check the actual transcript before confirming an action.

For the desktop path, build with `npm.cmd run build` and run `npm.cmd run smoke` with `JARVIS_VOICE_ONLY=1` in the environment. The test uses synthetic audio, preview mode and a real local model. The speech measurement spans the detected end of the command through the start of scheduled playback. A slow model or a machine rendering speech slower than real time can still cause delays.

### Desktop observations

| Synthetic command or question | Time until speech |
| --- | ---: |
| “What time is it?” | 0.87–1.01 s |
| Calculator preview with preview notice cached | 0.44–0.68 s |
| “Wake up Friday, search Google for solar energy” | 1.43 s |
| Same search addressed to JARVIS | 4.58 s |
| “Why does the moon have phases?” with local Qwen | 3.63–4.82 s |

The paired searches were a single run with FRIDAY first and no web action. Both used the standard recognition path. Add `JARVIS_QUERY_ONLY=1` alongside the voice test flag to repeat. A single pair cannot establish a consistent difference between agents. Clock, Calculator and Qwen ranges span development runs. The local model took 2.46–2.99 s to show its first text in those runs. The three-second speech goal remains open for longer requests.

## Guardrails

- After six quiet 20 ms frames the short-command recognizer can prepare a provisional transcript. It has a restricted vocabulary and a 55 ms wait limit at the endpoint. Search terms, approvals, dictation and destructive actions stay outside this shortcut.
- Once the utterance ends, eligible questions and Google or YouTube searches longer than 3.6 seconds and up to 6 seconds can use two local recognizers. Their transcripts must match after ignoring case, punctuation around the wake phrase and terminal punctuation. A disagreement, a digit or a protected draft sends longer queries through the full decoder. A synthetic wake-and-search sample with silence padding lasted 4.39 seconds, long enough to miss both previous fast paths.
- Setup prepares 92 fixed phrases per voice, including complete time-of-day greetings and a short preview notice. The displayed preview retains the full action and the spoken notice precedes its details.
- Short camera commands get a Halo vocabulary only while camera tools are active. Draft collection and approvals use regular recognition.
- Only fixed phrases are eligible for disk caching at normal speed. Dynamic answers, search queries and dictated content stay outside this cache. Both speakers use the same queue and cancellation logic. A stop clears scheduled audio and invalidates pending decodes.
- Streaming text is provisional until local response validation completes. Voice output can begin on a stable prefix. Desktop actions require the separate command or approval flow.
