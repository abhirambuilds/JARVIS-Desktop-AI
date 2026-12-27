# Phase 03 voice review

After the initial setup, run this sequence with Wi-Fi off. Open **Start JARVIS.cmd**, then open **Voice**. **Ctrl + Shift + J** also opens the panel. The microphone starts off. Select **Enable mic**. Watch the input meter and the waves leaving Earth as you speak. If the meter stays still, use **Input** to pick the microphone you are speaking into. The built-in input is labeled **Microphone Array** on the original test laptop.

| Agent | Wake phrase | Direct command | Result |
| --- | --- | --- | --- |
| JARVIS · US male | “Wake up Jarvis” | “Jarvis, systems check” | Microphone, offline recognition and clap status |
| FRIDAY · UK female | “Wake up Friday” | “Friday, daily briefing” | Current local date and time |

1. Select an agent and choose **Preview**. Switch agents during playback and check that the previous voice stops. Preview works with the microphone off.
2. Enable the microphone. Either wake phrase selects its agent from standby. Wait for **Listening for a command** or add your question in one breath. Try “Wake up Friday, what time is it?” and “Hey Jarvis, who are you?” Try each direct command in the table. Both agents support time, date, status and help.
3. Turn on **Clap after name**. Say either name and clap once within about two seconds. A clap alone or a sentence like “See you Friday” should leave the assistant in standby. Test five wake phrases and five name-and-clap attempts per agent. Aim for at least nine successful wakes out of ten per agent and no false wakes during two minutes of background audio.
4. Ask for help. Interrupt with “Stop speaking”, “Friday, stop” or “Jarvis, stop” using the speaking agent’s name. Also try **Stop reply** and **Ctrl + Shift + J**. Spoken interruption depends on microphone placement and echo cancellation.
5. Say “Go to sleep” and check for **Standby**. Select **Mute mic** and confirm the Windows microphone indicator turns off. Try the wake phrase, a clap, and the shortcut while muted. The shortcut can open the panel. Select **Enable mic** to resume capture.
6. Close the voice panel and confirm capture stops. Return to the Phase 02 intro and try the opening and compact overlay.

Audio is processed in memory on this device using faster-whisper and Kokoro. The voice panel prefers the offline small.en recognizer after setup. The performance benchmark keeps its tiny.en model. Phase 04 adds local Qwen3 responses for open questions. Voice requests stay on the device.

Report wake successes out of five, clap successes out of five, false wakes, your preferred voice, and interruption results.

[Offline Kokoro runtime and voices](https://github.com/thewh1teagle/kokoro-onnx) · [Whisper small.en](https://huggingface.co/Systran/faster-whisper-small.en)
