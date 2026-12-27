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
    "command": ("am_onyx", "en-us"),
    "command_uk": ("bm_lewis", "en-gb"),
    "michael": ("am_michael", "en-us"),
    "george": ("bm_george", "en-gb"),
}
COMMAND_VOICES = {"command", "command_uk"}


def master_command_voice(samples, rate):
    """Give a low-register speaker warmth and clarity on laptop speakers."""
    padded = np.pad(np.asarray(samples, np.float32), (rate // 32, rate // 16))
    frequencies = np.fft.rfftfreq(padded.size, 1 / rate)
    rumble_cut = frequencies**2 / (frequencies**2 + 46**2)
    warmth = 1 + .38 * np.exp(-.5 * ((frequencies - 155) / 86)**2)
    presence = 1 + .11 * np.exp(-.5 * ((frequencies - 2300) / 960)**2)
    treble = .76 + .24 / (1 + (frequencies / 4500)**4)
    filtered = np.fft.irfft(np.fft.rfft(padded) * rumble_cut * warmth * presence * treble, n=padded.size)
    active = filtered[np.abs(filtered) > .012]
    if active.size:
        rms = float(np.sqrt(np.mean(active * active)))
        filtered *= min(2.8, .19 / max(rms, .001))
    # Gentle saturation gives peaks room without a brickwall sound.
    return .91 * np.tanh(filtered / .91)


class VoiceOutput:
    def __init__(self):
        self.lock = threading.Lock()
        self.engine = None

    @property
    def installed(self):
        return (importlib.util.find_spec("kokoro_onnx") is not None
                and (VOICE_HOME / "kokoro-v1.0.int8.onnx").is_file()
                and (VOICE_HOME / "voices-v1.0.bin").is_file())

    def render(self, text, voice):
        from kokoro_onnx import Kokoro
        from onnxruntime import InferenceSession, SessionOptions

        speaker, language = VOICES[voice]
        with self.lock:
            if self.engine is None:
                options = SessionOptions()
                options.intra_op_num_threads = 4
                options.inter_op_num_threads = 1
                session = InferenceSession(str(VOICE_HOME / "kokoro-v1.0.int8.onnx"), options,
                                           providers=["CPUExecutionProvider"])
                self.engine = Kokoro.from_session(session, str(VOICE_HOME / "voices-v1.0.bin"))
            samples, rate = self.engine.create(text, voice=speaker,
                                               speed=.96 if voice in COMMAND_VOICES else 1.0,
                                               lang=language)

        if voice in COMMAND_VOICES:
            samples = master_command_voice(samples, rate)

        audio = io.BytesIO()
        with wave.open(audio, "wb") as stream:
            stream.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            stream.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
        return audio.getvalue()
