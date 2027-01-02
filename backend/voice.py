"""Local Kokoro speech output for the voice assistant."""

import importlib.util
import io
import os
from pathlib import Path
import threading
import wave

import numpy as np

VOICE_HOME = Path(os.environ["LOCALAPPDATA"]) / "Jarvis" / "phase03"
VOICES = {
    "jarvis": ("am_onyx", "en-us", .95),
    "friday": ("bf_isabella", "en-gb", 1.0),
}


def master_ai_voice(samples, rate, female):
    """JARVIS: sleek warm-baritone cinematic AI clarity. FRIDAY: studio-clean natural voice."""
    padded = np.pad(np.asarray(samples, np.float32), (rate // 36, rate // 9))
    frequencies = np.fft.rfftfreq(padded.size, 1 / rate)
    rumble_cut = frequencies**2 / (frequencies**2 + (72 if not female else 68)**2)
    warmth = 1 + (.28 if not female else .24) * np.exp(-.5 * ((frequencies - (225 if female else 128)) / 90)**2)
    presence = 1 + (.36 if not female else .28) * np.exp(-.5 * ((frequencies - (3600 if female else 3100)) / 1100)**2)
    treble = .82 + .18 / (1 + (frequencies / (6400 if not female else 6000))**4)
    spectrum = np.fft.rfft(padded)
    filtered = np.fft.irfft(spectrum * rumble_cut * warmth * presence * treble, n=padded.size)
    clock = np.arange(padded.size) / rate
    if female:
        # Pure natural studio polish for FRIDAY (no ring modulation — crisp, warm, effortless).
        dry = filtered.copy()
        for delay, gain in ((.024, .042), (.048, .022)):
            shift = round(rate * delay)
            if shift < filtered.size:
                filtered[shift:] += dry[:-shift] * gain
    else:
        # Sleek cinematic AI character for JARVIS: refined low-distortion dual-harmonic
        # shimmer strictly inside the articulation band plus subtle precision chamber reflections.
        circuit = np.exp(-.5 * ((frequencies - 2050) / 1000)**2) * rumble_cut
        parallel = np.fft.irfft(spectrum * circuit, n=padded.size)
        carrier = .62 * np.sin(2 * np.pi * 48 * clock) + .38 * np.sin(2 * np.pi * 96 * clock)
        filtered += .14 * parallel * (.45 + .55 * carrier)
        dry = filtered.copy()
        for delay, gain in ((.009, .14), (.021, .09), (.043, .04)):
            shift = round(rate * delay)
            if shift < filtered.size:
                filtered[shift:] += dry[:-shift] * gain
    active = filtered[np.abs(filtered) > .012]
    if active.size:
        rms = float(np.sqrt(np.mean(active * active)))
        filtered *= min(3.0 if not female else 2.8, (.20 if not female else .19) / max(rms, .001))
    # Gentle saturation gives peaks room without harsh clipping.
    return .91 * np.tanh(filtered / .91)


CUES = ("Opening WhatsApp.", "Opening ChatGPT.", "Opening Gmail.", "Opening Google.",
        "Searching Google.", "Opening Calculator.", "Closing Calculator.", "Done.",
        "All set.", "Right away.", "On it.", "Standing by.", "Back in standby.",
        "Switching to Friday.", "Switching to Jarvis.",
        "Speaking slower.", "Speaking faster.", "Back to normal speed.",
        "I will keep answers short.", "I will explain in more detail.",
        "Good morning.", "Good afternoon.", "Good evening.", "Working late.",
        "Jarvis online and listening.", "Friday online and listening.",
        "Opening YouTube.", "Opening Chrome.", "Opening Notepad.", "Opening Claude.",
        "Closing WhatsApp.", "Closing ChatGPT.", "Closing Gmail.", "Closing Google.",
        "Switching off.", "Cancelled.", "What should I ask?", "What should I type?",
        "What email address should I use?", "What phone number, including country code?",
        "What is the subject?", "What should the message say?",
        "I am Jarvis. Standing by for your command.", "I am Friday. How can I help?",
        "Local voice services are running. Your microphone audio stays on this device.",
        "Systems check complete. Microphone active. Local recognition online. Clap detection is enabled.",
        "Systems check complete. Microphone active. Local recognition online. Clap detection is disabled.")

# Append only. Existing disk keys are positional. Never cache dictation, search
# terms, model responses, contact names or text taken from the screen.
CUES += ("Closing Notepad.", "Searching YouTube.", "Closing YouTube.",
         "Opening File Explorer.", "Opening VS Code.", "Opening Settings.",
         "Opening Google Calendar.", "Opening Chess.com.", "Closing Chrome.",
         "Closing Claude.", "Closing File Explorer.", "Closing Settings.",
         "Opening Microsoft Edge.", "Opening Spotify.", "Closing Spotify.",
         "Minimizing Calculator.", "Restoring Calculator.", "Maximizing Calculator.",
         "Minimizing Notepad.", "Restoring Notepad.", "Maximizing Notepad.",
         "Closing that window.", "Closing it now.", "Adjusted.", "Very well.",
         "Timer paused.", "Timer resumed.", "Timer cancelled.", "Time is up.",
         "Reminder set.", "Reminder cancelled.", "Stopwatch started.", "Stopwatch paused.",
         "Stopwatch reset.", "Stopwatch resumed.", "Review the request on screen. Do you approve?")
CUES += ("Preview only.",) + tuple(
    f"{greeting} {agent} online and listening."
    for greeting in ("Good morning.", "Good afternoon.", "Good evening.", "Working late.")
    for agent in ("Jarvis", "Friday")
)


class VoiceOutput:
    def __init__(self):
        self.lock = threading.Lock()
        self.engine = None
        self.cues = {}

    @property
    def installed(self):
        return (importlib.util.find_spec("kokoro_onnx") is not None
                and (VOICE_HOME / "kokoro-v1.0.int8.onnx").is_file()
                and (VOICE_HOME / "voices-v1.0.bin").is_file())

    def _cache_path(self, text, voice):
        folder = "cues-v3" if voice == "jarvis" else "cues-v2"
        return VOICE_HOME / folder / f"{voice}-{CUES.index(text)}.wav"

    def cached(self, text, voice, speed_scale=1.0):
        return (abs(speed_scale - 1.0) < 1e-3 and text in CUES
                and self._cache_path(text, voice).is_file())

    def render(self, text, voice, speed_scale=1.0):
        speed_scale = min(1.35, max(0.75, float(speed_scale)))
        use_cache = abs(speed_scale - 1.0) < 1e-3 and text in CUES
        cache = None
        if use_cache:
            cache = self._cache_path(text, voice)
            if (voice, text) in self.cues:
                return self.cues[voice, text]
            if cache.is_file():
                result = cache.read_bytes()
                self.cues[voice, text] = result
                return result
        from kokoro_onnx import Kokoro
        from onnxruntime import InferenceSession, SessionOptions

        speaker, language, base_speed = VOICES[voice]
        speed = min(1.45, max(0.70, base_speed * speed_scale))
        with self.lock:
            if self.engine is None:
                options = SessionOptions()
                options.intra_op_num_threads = min(12, os.cpu_count() or 4)
                options.add_session_config_entry("session.intra_op.allow_spinning", "0")
                options.inter_op_num_threads = 1
                session = InferenceSession(str(VOICE_HOME / "kokoro-v1.0.int8.onnx"), options,
                                           providers=["CPUExecutionProvider"])
                self.engine = Kokoro.from_session(session, str(VOICE_HOME / "voices-v1.0.bin"))
            samples, rate = self.engine.create(text, voice=speaker, speed=speed, lang=language)

        # Preserve the consonant attack while trimming model padding between phrases.
        active = np.flatnonzero(np.abs(samples) > .003)
        if active.size:
            samples = samples[max(0, active[0] - rate // 35):active[-1] + rate // 24]
        samples = master_ai_voice(samples, rate, female=voice == "friday")

        audio = io.BytesIO()
        with wave.open(audio, "wb") as stream:
            stream.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            stream.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
        result = audio.getvalue()
        # Only fixed cues are cached. Never retain questions or search text.
        if cache:
            with self.lock:
                self.cues[voice, text] = result
                try:
                    cache.parent.mkdir(exist_ok=True)
                    temp = cache.with_suffix(f".{os.getpid()}.part")
                    temp.write_bytes(result)
                    temp.replace(cache)
                except OSError:
                    pass
        return result
