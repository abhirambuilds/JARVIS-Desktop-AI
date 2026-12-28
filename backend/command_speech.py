"""Low-latency local recognition for bounded command vocabulary."""

import threading
import numpy as np


class CommandSpeech:
    def __init__(self, directory):
        self.directory = directory
        self.model = None
        self.lock = threading.Lock()
        self.available = all((directory / file).is_file() for file in ("model.int8.onnx", "tokens.txt"))

    def recognize(self, pcm):
        if not self.available:
            return ""
        with self.lock:
            try:
                if self.model is None:
                    from sherpa_onnx import OfflineRecognizer
                    self.model = OfflineRecognizer.from_nemo_ctc(
                        model=str(self.directory / "model.int8.onnx"),
                        tokens=str(self.directory / "tokens.txt"), num_threads=3)
                audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
                level = float(np.quantile(np.abs(audio), .95))
                audio *= min(12, max(1, .12 / max(.001, level)))
                stream = self.model.create_stream()
                stream.accept_waveform(16000, np.clip(audio, -1, 1))
                self.model.decode_stream(stream)
                return stream.result.text.strip()
            except (ImportError, RuntimeError, ValueError, OSError):
                self.available = False
                return ""
