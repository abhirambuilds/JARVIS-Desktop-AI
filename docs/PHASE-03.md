# Phase 03 voice review

After the initial setup, run this sequence with Wi-Fi off. Open **Start JARVIS.cmd**, then open **Voice**. **Ctrl + Shift + J** also opens the panel. The microphone starts off. Select **Enable mic**. Watch the input meter and the waves leaving Earth as you speak. If the meter stays still, use **Input** to pick the microphone you are speaking into. The built-in input is labeled **Microphone Array** on the original test laptop.

1. Wake JARVIS five times with “Wake up Jarvis.” Wait for **Listening for a command**, or say “Wake up Jarvis, what time is it?” in one breath. The panel shows when the phrase is being checked or needs another try. After each wake, select **Sleep** or say “Go to sleep” to return to standby.
2. Enable **Clap after “Jarvis”**. Say “Jarvis,” then clap once within about two seconds. Repeat five times, returning to standby each time. Try a clap by itself and play two minutes of ordinary background audio. The target is at least 9 of 10 intentional wakes and no accidental wakes during this run.
3. Wake it and ask “What time is it?” or “What is the date?” Verify the transcript and reply. “System status,” “Hello,” and “Help” are also available. Each reply returns the assistant to standby.
4. Use **Preview** to compare **Sentinel · Male AI** and **Aura · Female AI**. Sentinel is the default. Both profiles use local Kokoro synthesis with subtle electronic processing. Ask for **Help**, then say “Stop speaking” during the reply. Try **Stop reply** and **Ctrl + Shift + J** to interrupt as well. Spoken interruption depends on your microphone and echo cancellation.
5. Say “Go to sleep” and check for **Standby**. Select **Mute mic** and confirm the Windows microphone indicator turns off. Try the wake phrase, a clap, and the shortcut while muted. The shortcut can open the panel. Select **Enable mic** to resume capture.
6. Close the voice panel and confirm capture stops. Return to the Phase 02 intro and try the opening and compact overlay.

Audio is processed in memory on this device using faster-whisper and Kokoro. The voice panel prefers the offline small.en recognizer after setup. The performance benchmark keeps its tiny.en model. Hybrid model routing is planned for Phase 04.

Report wake successes out of five, clap successes out of five, false wakes, your preferred voice, and interruption results.

[Offline Kokoro runtime and voices](https://github.com/thewh1teagle/kokoro-onnx) · [Whisper small.en](https://huggingface.co/Systran/faster-whisper-small.en)
