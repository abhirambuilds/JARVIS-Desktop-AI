import asyncio
import json
import os
import shutil
import socket
import subprocess
import threading
import time
from pathlib import Path

import httpx
import numpy as np
import psutil
import pywintypes
from faster_whisper import WhisperModel

from command_speech import collapse_repetitions, prepare_speech

HOME = Path(os.environ["LOCALAPPDATA"]) / "Jarvis" / "phase01"
MODEL = "qwen3:4b"
PROMPT = "Explain in plain English how a computer renders a frame. Use a single paragraph of about 100 words."


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def stop_tree(process):
    if not process or process.poll() is not None:
        return
    try:
        children = psutil.Process(process.pid).children(recursive=True)
    except psutil.NoSuchProcess:
        children = []
    process.terminate()
    for child in children:
        try:
            child.kill()
        except psutil.NoSuchProcess:
            pass
    process.wait(timeout=5)


def payload(engine):
    options = dict(seed=42, temperature=0, num_ctx=2048, num_predict=64,
                   num_gpu=0 if engine == "CPU" else 99)
    return dict(model=MODEL, prompt=PROMPT, think=False, stream=True,
                keep_alive="3m", options=options)


def _model_job(process):
    # Only the private server spawned by this instance belongs to the job.
    # When Windows closes the backend handle after a crash or forced exit,
    # Ollama and its GPU/CPU workers cannot keep the model resident.
    import win32api
    import win32con
    import win32job

    job = win32job.CreateJobObject(None, f"Local\\JARVIS-Ollama-{process.pid}")
    try:
        info = win32job.QueryInformationJobObject(job, win32job.JobObjectExtendedLimitInformation)
        info["BasicLimitInformation"]["LimitFlags"] |= win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        win32job.SetInformationJobObject(job, win32job.JobObjectExtendedLimitInformation, info)
        handle = win32api.OpenProcess(win32con.PROCESS_SET_QUOTA | win32con.PROCESS_TERMINATE,
                                      False, process.pid)
        try:
            win32job.AssignProcessToJobObject(job, handle)
        finally:
            handle.Close()
        return job
    except Exception:
        job.Close()
        raise


class Inference:
    def __init__(self):
        self.process = None
        self.model_job = None
        self.vulkan = False
        self.model = None
        self.version = None
        self.error = None
        self.client = None

    def _logs(self, pipe):
        for line in pipe:
            if 'msg="inference compute"' in line and "library=Vulkan" in line:
                self.vulkan = True

    async def open(self):
        binary = shutil.which("ollama")
        if not binary:
            self.error = "Install Ollama, then restart JARVIS."
            return
        host = f"127.0.0.1:{port()}"
        self.process = subprocess.Popen(
            [binary, "serve"], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", errors="replace", creationflags=subprocess.CREATE_NO_WINDOW,
            env={**{key: value for key, value in os.environ.items() if key.upper() != "GROQ_API_KEY"},
                 "OLLAMA_HOST": host, "OLLAMA_VULKAN": "1",
                 "OLLAMA_IGPU_ENABLE": "1", "OLLAMA_NO_CLOUD": "1", "OLLAMA_NOPRUNE": "1",
                 "OLLAMA_MAX_LOADED_MODELS": "2"})
        try:
            self.model_job = _model_job(self.process)
        except (OSError, pywintypes.error, psutil.Error):
            # Some managed Windows environments disallow nested jobs.
            # Normal shutdown still terminates the owned process tree.
            self.model_job = None
        threading.Thread(target=self._logs, args=(self.process.stderr,), daemon=True).start()
        self.client = httpx.AsyncClient(base_url="http://" + host, timeout=90, trust_env=False)
        for _ in range(100):
            if self.process.poll() is not None:
                break
            try:
                self.version = (await self.client.get("/api/version")).raise_for_status().json()["version"]
                installed = (await self.client.get("/api/tags")).raise_for_status().json()["models"]
                self.model = next((x for x in installed if x["name"] == MODEL), None)
                if not self.model:
                    self.error = f"Run ollama pull {MODEL}, then restart JARVIS."
                return
            except httpx.HTTPError:
                await asyncio.sleep(0.15)
        self.error = "Local Ollama server could not start. Restart JARVIS."

    async def generate(self, engine):
        started = time.perf_counter()
        first = None
        async with self.client.stream("POST", "/api/generate", json=payload(engine)) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                chunk = json.loads(line)
                if chunk.get("response") and first is None:
                    first = time.perf_counter()
                if chunk.get("done") and chunk.get("eval_duration") and first:
                    return dict(tokens=chunk["eval_count"],
                                tps=round(chunk["eval_count"] * 1e9 / chunk["eval_duration"], 2),
                                firstMs=round((first - started) * 1000),
                                totalMs=round((time.perf_counter() - started) * 1000))
        raise RuntimeError("No usable timing data from Qwen.")

    async def verify(self, engine):
        loaded = (await self.client.get("/api/ps")).raise_for_status().json()["models"]
        entry = next((x for x in loaded if x["name"] == MODEL), None)
        if not entry or "size_vram" not in entry:
            raise RuntimeError("Ollama did not report memory placement.")
        vram = entry["size_vram"]
        if (engine == "Vulkan") != (vram > 0):
            raise RuntimeError(f"{engine} placement could not be verified.")
        return vram

    async def unload(self):
        if self.client and self.model:
            result = await self.client.post("/api/generate", json={"model": MODEL, "keep_alive": 0})
            result.raise_for_status()

    async def close(self):
        if self.client:
            await self.client.aclose()
        try:
            stop_tree(self.process)
        finally:
            if self.model_job is not None:
                self.model_job.Close()
                self.model_job = None


class Speech:
    def __init__(self, model_path=HOME / "tiny.en", cpu_threads=2):
        self.model = None
        self.lock = threading.Lock()
        self.model_path = model_path
        self.cpu_threads = cpu_threads

    def _load(self):
        if self.model is None:
            self.model = WhisperModel(str(self.model_path), device="cpu", cpu_threads=self.cpu_threads,
                                      compute_type="int8", local_files_only=True)

    def warm(self):
        with self.lock:
            self._load()
            segments, _ = self.model.transcribe(np.zeros(1600, np.float32), language="en", beam_size=1)
            list(segments)

    def recognize_audio(self, audio, name_hint=False, *, halo=False):
        with self.lock:
            self._load()
            # Whisper can echo its entire vocabulary hint on a short name plus clap.
            # Retry that clip without the hint before accepting a transcript.
            hint = "Jarvis, Friday, wake up, systems check, daily briefing, stop, hello"
            if not name_hint:
                hint = (
                    "Jarvis, Friday, Activate Halo Desk, Halo mode, Entity mode, Activate cam, Camera off, "
                    "Normal mode, Show commands, Open WhatsApp, Chrome, YouTube, Calculator, Notepad, VS Code, "
                    "Gmail, ChatGPT, Claude, Gemini, Spotify, Close, Minimize, Maximize, Restore, Search Google, "
                    "Search YouTube, Volume up, Volume down."
                )
            if halo and not name_hint:
                hint = ("Air mouse, Air canvas, Air keyboard, Air calculator, Air synth, Radial menu, "
                        "Presentation mode, Physics sandbox, Gesture macros, Media gestures, "
                        "Window gestures, Model gestures, Desk gestures, Camera off, Jarvis, Friday, Stop.")
            for vocabulary in (hint, None):
                segments, _ = self.model.transcribe(audio, language="en", beam_size=3 if name_hint else 1,
                                                    temperature=0, condition_on_previous_text=False,
                                                    compression_ratio_threshold=2.2,
                                                    no_speech_threshold=.55, log_prob_threshold=-1.10,
                                                    hotwords=vocabulary)
                text = " ".join(segment.text.strip() for segment in segments
                                if segment.no_speech_prob < .72).strip()
                text, looped = collapse_repetitions(text)
                if looped:
                    return ""
                if text.lower().rstrip(".!") != hint.lower().rstrip(".!"):
                    if text.strip():
                        return text
            # Recovery pass on Silero-verified speech that Whisper dropped on pass 1:
            # wider beam, mild temperature fallback, zero hotword bias.
            if len(audio) >= 8000:
                segments, _ = self.model.transcribe(audio, language="en", beam_size=3,
                                                    temperature=(0.0, 0.2), condition_on_previous_text=False,
                                                    compression_ratio_threshold=2.2,
                                                    no_speech_threshold=.65, log_prob_threshold=-1.35)
                recovered = " ".join(segment.text.strip() for segment in segments
                                     if segment.no_speech_prob < .82).strip()
                recovered, looped = collapse_repetitions(recovered)
                if not looped and recovered:
                    return recovered
            return ""

    def recognize(self, pcm, name_hint=False):
        # Condition audio identically to CommandSpeech (rumble removal, gentle stationary
        # denoising, active-RMS normalization) with brief leading/trailing silence.
        return self.recognize_audio(prepare_speech(pcm, denoise=True, pre_pad=1600, post_pad=1600), name_hint)

    def sample(self):
        with self.lock:
            import wave
            self._load()
            with wave.open(str(HOME / "reference.wav")) as audio:
                pcm = np.frombuffer(audio.readframes(audio.getnframes()), dtype="<i2").astype("float32") / 32768
            start = time.perf_counter()
            segments, _ = self.model.transcribe(pcm, language="en", beam_size=1)
            words = " ".join(segment.text for segment in segments).lower()
            if "system" not in words or "report" not in words:
                raise RuntimeError("Speech sample did not match the reference.")
            return round((time.perf_counter() - start) * 1000, 1)
