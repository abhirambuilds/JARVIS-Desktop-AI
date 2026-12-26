# Phase 02 review

1. Close any running JARVIS window, then launch **Start JARVIS.cmd**. Watch the 11.8-second opening. The blue target should expand into a ring tunnel, resolve into a lit globe, separate into seven orbital discs, and unfold into the workspace.
2. Click **Replay with clip audio** to hear the matching excerpt from the local reference. Click **Skip opening** during replay and check that the audio stops. **Replay opening** runs the sequence silently.
3. Cycle through **Standby**, **Listening**, **Thinking**, **Speaking**, and **Error**. Check the labels and visual cues. Click **Play sample** on the Audio response panel and watch the ring and waveform react to the test tone. These are interface previews.
4. Enter **Fullscreen**, switch to **Compact overlay**, then click **Restore window**. Check that fullscreen returns and the workspace panels reappear.
5. Open the **Performance lab** using the left panel and return to the interface. Hide and show the workspace using the toolbar.
6. Enable **Reduced motion** and reopen JARVIS. Check that the opening is skipped and the core stays still. Turn it off and replay the opening to restore the animation.

The number shown after a full opening measures browser animation frame intervals. The visuals are drawn in real time with React Three Fiber and GLSL.

The clip audio control appears when a local MP3 is present at `public/local-media/opening.mp3` and the app has been rebuilt. This directory is ignored by Git so the shared project contains the original animation and its synthesized test tone.

![Four stages of the JARVIS opening](assets/opening-sequence.jpg)
