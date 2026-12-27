"""Local Kokoro speech output for the voice assistant."""

import importlib.util
import io
import os
from pathlib import Path
import threading
import wave

import numpy as np

VOICE_HOME = Path(os.environ["LOCALAPPDATA"]) / "Jarvis" / "phase03"
VOICES = {"michael": ("am_michael", "en-us"), "george": ("bm_george", "en-gb")}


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
            samples, rate = self.engine.create(text, voice=speaker, speed=1.0, lang=language)

        audio = io.BytesIO()
        with wave.open(audio, "wb") as stream:
            stream.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            stream.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
        return audio.getvalue()
