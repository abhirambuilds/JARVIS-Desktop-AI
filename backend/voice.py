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
    """Keep speech clear, with a quiet synthetic layer and short reflections."""
    padded = np.pad(np.asarray(samples, np.float32), (rate // 36, rate // 9))
    frequencies = np.fft.rfftfreq(padded.size, 1 / rate)
    rumble_cut = frequencies**2 / (frequencies**2 + 46**2)
    warmth = 1 + .31 * np.exp(-.5 * ((frequencies - (220 if female else 150)) / 96)**2)
    presence = 1 + .15 * np.exp(-.5 * ((frequencies - 2200) / 960)**2)
    treble = .74 + .26 / (1 + (frequencies / 4600)**4)
    spectrum = np.fft.rfft(padded)
    filtered = np.fft.irfft(spectrum * rumble_cut * warmth * presence * treble, n=padded.size)
    # A voice-band parallel layer adds an electronic edge without masking consonants.
    circuit = np.exp(-.5 * ((frequencies - 1720) / 780)**2) * rumble_cut
    parallel = np.fft.irfft(spectrum * circuit, n=padded.size)
    clock = np.arange(padded.size) / rate
    filtered += .15 * parallel * (.46 + .54 * np.sin(2 * np.pi * (92 if female else 71) * clock))
    dry = filtered.copy()
    for delay, gain in ((.027, .072), (.052, .036)):
        shift = round(rate * delay)
        filtered[shift:] += dry[:-shift] * gain
    active = filtered[np.abs(filtered) > .012]
    if active.size:
        rms = float(np.sqrt(np.mean(active * active)))
        filtered *= min(2.8, .19 / max(rms, .001))
    # Gentle saturation gives peaks room without a brickwall sound.
    return .91 * np.tanh(filtered / .91)


CUES = ("Opening WhatsApp.", "Opening ChatGPT.", "Opening Gmail.", "Opening Google.",
        "Searching Google.", "Opening Calculator.", "Closing Calculator.", "Done.",
        "Opening YouTube.", "Opening Chrome.", "Opening Notepad.", "Opening Claude.",
        "Closing WhatsApp.", "Closing ChatGPT.", "Closing Gmail.", "Closing Google.",
        "Switching off.", "Cancelled.", "What should I ask?", "What should I type?",
        "What email address should I use?", "What phone number, including country code?",
        "What is the subject?", "What should the message say?",
        "I am Jarvis. Standing by for your command.", "I am Friday. How can I help?",
        "Local voice services are running. Your microphone audio stays on this device.",
        "Systems check complete. Microphone active. Local recognition online. Clap detection is enabled.",
        "Systems check complete. Microphone active. Local recognition online. Clap detection is disabled.")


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

    def cached(self, text, voice):
        return text in CUES and (VOICE_HOME / "cues-v1" / f"{voice}-{CUES.index(text)}.wav").is_file()

    def render(self, text, voice):
        cache = None
        if text in CUES:
            cache = VOICE_HOME / "cues-v1" / f"{voice}-{CUES.index(text)}.wav"
            if (voice, text) in self.cues:
                return self.cues[voice, text]
            if cache.is_file():
                return cache.read_bytes()
        from kokoro_onnx import Kokoro
        from onnxruntime import InferenceSession, SessionOptions

        speaker, language, speed = VOICES[voice]
        with self.lock:
            if self.engine is None:
                options = SessionOptions()
                options.intra_op_num_threads = min(8, os.cpu_count() or 4)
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
