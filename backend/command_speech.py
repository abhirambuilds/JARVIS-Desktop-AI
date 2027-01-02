"""Low-latency local recognition for bounded command vocabulary."""

import re
import threading
import numpy as np

_PHANTOM_EXACT = {
    "you",
    "thank you",
    "thanks for watching",
    "thank you for watching",
    "please subscribe",
    "subscribe",
    "like and subscribe",
    "blank audio",
    "music",
    "applause",
    "laughter",
    "silence",
    "inaudible",
    "subtitles by the amara org community",
}

_GREETINGS = {"hi", "hello", "hey", "hey there", "hello there"}


def _words(text):
    return re.sub(r"[^\w]+", " ", text.lower()).strip()


def remove_rumble(audio, cutoff=90.0, rate=16000):
    """Remove DC offset and low-frequency fan/hum rumble without dulling speech."""
    if len(audio) < 64:
        return audio.astype(np.float32, copy=False)
    centered = audio.astype(np.float32, copy=False) - float(np.mean(audio))
    freqs = np.fft.rfftfreq(len(centered), 1.0 / rate)
    gain = freqs**2 / (freqs**2 + cutoff**2)
    return np.fft.irfft(np.fft.rfft(centered) * gain, n=len(centered)).astype(np.float32)


def suppress_stationary_noise(audio, floor_gain=0.34, alpha=0.85):
    """Gently attenuate steady fan/hiss noise while protecting soft Indian English consonants."""
    win, hop = 512, 160
    if len(audio) < win * 3:
        return audio
    window = np.hanning(win).astype(np.float32)
    frames = np.lib.stride_tricks.sliding_window_view(audio, win)[::hop]
    rms = np.sqrt(np.mean(frames * frames, axis=1))
    peak_rms = float(rms.max())
    quiet_rms = float(np.quantile(rms, 0.15))
    # Leave clean clips untouched so speech formants stay crisp.
    if peak_rms < 1e-5 or quiet_rms < max(0.002, peak_rms * 0.04):
        return audio
    spec = np.fft.rfft(frames * window, axis=1)
    mag = np.abs(spec)
    noise_mag = np.quantile(mag, 0.15, axis=0, keepdims=True)
    gain = np.maximum(floor_gain, np.maximum(0.0, mag - alpha * noise_mag) / (mag + 1e-6))
    clean_frames = np.fft.irfft(spec * gain, n=win, axis=1).astype(np.float32) * window
    out = np.zeros(len(audio), dtype=np.float32)
    wsum = np.zeros(len(audio), dtype=np.float32)
    for i in range(len(frames)):
        start = i * hop
        out[start:start + win] += clean_frames[i]
        wsum[start:start + win] += window * window
    return np.where(wsum > 1e-4, out / np.maximum(wsum, 1e-4), audio).astype(np.float32)


def normalize_speech(audio, target=0.10, max_gain=12.0):
    """Normalize using active-speech RMS so quiet mics and deep voices match level."""
    peak = float(np.max(np.abs(audio)))
    if peak < 1e-5:
        return audio
    active = audio[np.abs(audio) > max(0.003, peak * 0.1)]
    rms = float(np.sqrt(np.mean(active * active))) if active.size else peak
    gain = min(max_gain, max(1.0, target / max(0.001, rms)))
    return np.clip(audio * gain, -1.0, 1.0).astype(np.float32)


def prepare_speech(pcm, denoise=True, pre_pad=1600, post_pad=3200):
    """Convert mono 16 kHz PCM16 into conditioned float32 audio for ASR."""
    audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
    audio = remove_rumble(audio, cutoff=90.0)
    if denoise:
        audio = suppress_stationary_noise(audio)
    audio = normalize_speech(audio, target=0.10)
    if pre_pad or post_pad:
        audio = np.pad(audio, (pre_pad, post_pad))
    return audio


def contains_speech(pcm):
    """Require multiple voiced 32 ms frames before a decoder can invent words."""
    audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
    if len(audio) < 2048 or float(np.max(np.abs(audio))) < 0.003:
        return False
    # Strip DC offset and sub-85 Hz fan/AC rumble before Silero scores speech.
    audio = remove_rumble(audio, cutoff=85.0)
    return _vad_has_speech(audio)


def _vad_has_speech(audio):
    from faster_whisper.vad import get_vad_model
    if float(np.max(np.abs(audio))) < 0.003:
        return False
    # A pitched notification with a changing volume can pass neural VAD.
    # Reject only sustained, almost single-frequency clips. Keep mixed speech.
    if len(audio) >= 6400:
        power = np.abs(np.fft.rfft(audio * np.hanning(len(audio)))) ** 2
        peak = int(np.argmax(power))
        width = max(3, round(12 * len(audio) / 16000))
        if power[max(0, peak-width):peak+width+1].sum() > .992 * power.sum():
            return False
    padded = np.pad(audio, (0, -len(audio) % 512))
    probabilities = get_vad_model()(padded)
    # Ignore impulses, notification tones, steady fans and room noise.
    voiced = probabilities >= 0.50
    return bool(probabilities.max() >= 0.70 and
                np.convolve(voiced, np.ones(4), mode="valid").max() >= 3)


def detect_and_prepare(pcm, denoise=True, pre_pad=1600, post_pad=3200):
    """Run rumble removal once, gate via Silero VAD, and return conditioned float32 audio (or None)."""
    audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
    if len(audio) < 2048 or float(np.max(np.abs(audio))) < 0.003:
        return None
    audio = remove_rumble(audio, cutoff=88.0)
    if not _vad_has_speech(audio):
        return None
    if denoise:
        audio = suppress_stationary_noise(audio)
    audio = normalize_speech(audio, target=0.10)
    if pre_pad or post_pad:
        audio = np.pad(audio, (pre_pad, post_pad))
    return audio


def greeting(text):
    return _words(text) in _GREETINGS


_REPAIRS = (
    (re.compile(r"\b(?:you tube|u tube|youtoob|you toob)\b", re.I), "YouTube"),
    (re.compile(r"\b(?:g mail|gee mail|gemail|ji mail)\b", re.I), "Gmail"),
    (re.compile(r"\b(?:chat gbt|check gpt|chat jibitty|chat g p t|chat gp t)\b", re.I), "ChatGPT"),
    (re.compile(r"\b(?:v s code|vs court|we yes code|b s code|vee ess code)\b", re.I), "VS Code"),
    (re.compile(r"\b(?:calculate her|cal culator|calulator|calculater|kalkulator|calci)\b", re.I), "Calculator"),
    (re.compile(r"\b(?:note pad|noteped|not pad)\b", re.I), "Notepad"),
    (re.compile(r"\b(?:power point|pawar point)\b", re.I), "PowerPoint"),
    (re.compile(r"\b(?:spot if i|sportify|spotyfy)\b", re.I), "Spotify"),
    (re.compile(r"\b(?:file explore|file explora)\b", re.I), "File Explorer"),
    (re.compile(r"\b(?:google crome|crome)\b", re.I), "Chrome"),
    (re.compile(r"\b(?:watsapp|watts ?app|whats app|whatsup app)\b", re.I), "WhatsApp"),
    (re.compile(r"\b(?:git hab|get hub)\b", re.I), "GitHub"),
    (re.compile(r"\b((?:open|launch|close|minimize|maximize|restore|focus)\s+)linked\s+in\b", re.I), r"\1LinkedIn"),
    (re.compile(r"\b((?:open|launch|close|minimize|maximize|restore|focus)\s+)chess\s+(?:com|dot com)\b", re.I), r"\1Chess.com"),
    (re.compile(r"\b(?:(?:make|makeup|back|pick|take|break)\s*up|wake\s*of)[\s,]+(jarvis|jervis|jarves|jarvish|jarviz|friday|fryday|fraiday)\b", re.I), r"wake up \1"),
    (re.compile(r"\b(jarvis|jervis|jarves|jarvish|jarviz|friday|fryday|fraiday)[\s,]+(?:make|makeup)\s*up\b", re.I), r"\1 wake up"),
    (re.compile(r"\b(?:hello|hallow|hollow)\s+(desk|mode)\b", re.I), r"Halo \1"),
    (re.compile(r"^go to slip$", re.I), "go to sleep"),
    (re.compile(r"\b((?:open|launch|close|minimize|maximize|restore|focus)\s+)whats?\s*up\b", re.I), r"\1WhatsApp"),
    (re.compile(r"\b((?:open|launch|close|minimize|maximize|restore|focus)\s+)what['’]s\s+up\b", re.I), r"\1WhatsApp"),
    (re.compile(r"\b((?:open|launch|close|minimize|maximize|restore|focus)\s+)mail\b", re.I), r"\1Gmail"),
    (re.compile(r"\b((?:open|launch|close|minimize|maximize|restore|focus)\s+)explorer\b", re.I), r"\1File Explorer"),
    (re.compile(r"\b(?:open|start|turn on)\s+(?:the\s+)?web\s*cam\b", re.I), "activate cam"),
    (re.compile(r"\b(?:close|stop|turn off)\s+(?:the\s+)?web\s*cam\b", re.I), "camera off"),
    (re.compile(r"\b(increase|decrease|raise|lower)\s+the\s+volume\b", re.I), r"\1 volume"),
    (re.compile(r"\b(?:show|sho|sure|shore|so)[, ]+(?:the[, ]+)?(?:camera[, ]+)?preview\b", re.I), "Show preview"),
    (re.compile(r"\b(ask\s+)cloud\b", re.I), r"\1Claude"),
)


def repair_transcript(text):
    """Repair high-frequency ASR splits/homophones without altering general questions."""
    if not text:
        return text
    out = text
    for pattern, replacement in _REPAIRS:
        out = pattern.sub(replacement, out)
    return out


def is_phantom(text):
    """Reject common silence/noise hallucinations emitted as standalone utterances."""
    cleaned = _words(text)
    if not cleaned:
        return True
    if cleaned in _PHANTOM_EXACT:
        return True
    return cleaned.startswith(("subtitles by ", "transcribed by ", "captioned by "))


def collapse_repetitions(text):
    """Collapse runaway decoder repetition loops (e.g., 'Friday, Friday, ...')."""
    tokens = text.split()
    if len(tokens) < 4:
        return text.strip(), False
    # Check repeating 1..3-word n-grams repeated 4+ times consecutively.
    i = 0
    out = []
    looped = False
    while i < len(tokens):
        matched = False
        for n in (1, 2, 3):
            if i + n * 4 > len(tokens):
                continue
            unit = [t.lower().strip(".,!?") for t in tokens[i:i + n]]
            if not any(unit):
                continue
            count = 1
            while i + (count + 1) * n <= len(tokens):
                nxt = [t.lower().strip(".,!?") for t in tokens[i + count * n:i + (count + 1) * n]]
                if nxt == unit:
                    count += 1
                else:
                    break
            if count >= 4:
                out.extend(tokens[i:i + n])
                i += count * n
                looped = True
                matched = True
                break
        if not matched:
            out.append(tokens[i])
            i += 1
    return " ".join(out).strip(), looped


class CommandSpeech:
    def __init__(self, directory):
        self.directory = directory
        self.model = None
        self.lock = threading.Lock()
        self.available = all((directory / file).is_file() for file in ("model.int8.onnx", "tokens.txt"))

    def recognize_audio(self, audio):
        if not self.available:
            return ""
        with self.lock:
            try:
                if self.model is None:
                    from sherpa_onnx import OfflineRecognizer
                    self.model = OfflineRecognizer.from_nemo_ctc(
                        model=str(self.directory / "model.int8.onnx"),
                        tokens=str(self.directory / "tokens.txt"), num_threads=3)
                stream = self.model.create_stream()
                stream.accept_waveform(16000, audio)
                self.model.decode_stream(stream)
                return stream.result.text.strip()
            except (ImportError, RuntimeError, ValueError, OSError):
                self.available = False
                return ""

    def recognize(self, pcm):
        if not self.available:
            return ""
        # Leading/trailing silence padding prevents NeMo CTC from clipping edges.
        return self.recognize_audio(prepare_speech(pcm, denoise=True, pre_pad=1600, post_pad=3200))
