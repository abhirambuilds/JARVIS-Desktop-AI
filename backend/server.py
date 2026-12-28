import asyncio
import contextlib
from difflib import SequenceMatcher
import json
import os
import platform
import re
import secrets
import socket
import winreg
from pathlib import Path

import httpx
import psutil
import uvicorn
from fastapi import BackgroundTasks, FastAPI, Request, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from workload import HOME, Inference, Speech, payload
from command_speech import CommandSpeech
from voice import VOICES, VOICE_HOME, VoiceOutput
from routing import RouteRequest, Router
from desktop_actions import DesktopActions, TARGETS, parse_command

token = secrets.token_urlsafe(32)
inference = Inference()
speech = Speech()
quick_input = Speech(cpu_threads=4) if (HOME / "tiny.en" / "model.bin").is_file() else None
voice_input = Speech(VOICE_HOME / "small.en", cpu_threads=4) if (VOICE_HOME / "small.en" / "model.bin").is_file() else speech
voice_output = VoiceOutput()
command_input = CommandSpeech(VOICE_HOME / "parakeet")
routing = Router(inference)
desktop = DesktopActions()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
active = asyncio.Lock()
speech_input_busy = asyncio.Lock()
speech_output_busy = asyncio.Lock()
routing_busy = asyncio.Lock()
warming = asyncio.Lock()


async def warm_local():
    if not (active.locked() or routing_busy.locked() or warming.locked()):
        async with warming:
            await routing.warm()


def hardware():
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0") as key:
        processor = winreg.QueryValueEx(key, "ProcessorNameString")[0].strip()
    return dict(cpu=processor, threads=psutil.cpu_count(), os=platform.platform(),
                ramGiB=round(psutil.virtual_memory().total / 2**30, 1))


def telemetry():
    ram = psutil.virtual_memory()
    battery = psutil.sensors_battery()
    return dict(cpu=psutil.cpu_percent(), usedGiB=round((ram.total-ram.available) / 2**30, 2),
                plugged=battery.power_plugged if battery else None)


async def session(ws):
    tasks = []
    engine = None
    prepared = False

    async def send(kind, **data):
        await ws.send_json(dict(type=kind, **data))

    async def monitor():
        psutil.cpu_percent()
        while True:
            await asyncio.sleep(1)
            await send("system", **telemetry())

    async def sample_voice():
        while True:
            await send("speech", ms=await asyncio.to_thread(speech.sample))
            await asyncio.sleep(4)

    async def sample_model():
        while True:
            await send("model", **await inference.generate(engine))

    async def prepare():
        nonlocal prepared
        async with warming:
            pass  # Let a prior panel's preload finish before switching benchmark engines.
        if inference.error:
            raise RuntimeError(inference.error)
        if engine == "Vulkan" and not inference.vulkan:
            raise RuntimeError("Vulkan was not detected.")
        warm, voice = await asyncio.gather(inference.generate(engine), asyncio.to_thread(speech.sample))
        vram = await inference.verify(engine)
        prepared = True
        await send("ready", engine=engine, vramBytes=vram, warmup=warm, speechMs=voice)

    async def guarded(job):
        try:
            await asyncio.wait_for(job(), 150 if job == prepare else None)
        except (RuntimeError, ValueError, TimeoutError, OSError, httpx.HTTPError) as exc:
            await send("error", message=f"{engine} · {str(exc) or 'Workload timeout'}")
        except Exception as exc:
            await send("error", message=f"Check local dependencies ({type(exc).__name__}).")

    async def stop():
        nonlocal prepared, engine
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        tasks.clear()
        prepared = False
        if engine:
            engine = None
            await inference.unload()

    watcher = asyncio.create_task(monitor())
    try:
        model = inference.model or {}
        await send("hello", **hardware(), vulkan=inference.vulkan, ollama=inference.version,
                   digest=model.get("digest"), quant=model.get("details", {}).get("quantization_level"),
                   error=inference.error, speech=(HOME / "reference.wav").exists() and
                   (HOME / "tiny.en" / "model.bin").exists(), protocol={k:payload(k) for k in ("CPU","Vulkan")})
        while True:
            action = await ws.receive_text()
            if action in ("CPU", "Vulkan") and not engine:
                if routing_busy.locked():
                    await send("error", message="Wait for the current model request before benchmarking.")
                    continue
                engine = action
                tasks.append(asyncio.create_task(guarded(prepare)))
            elif action == "run" and prepared:
                prepared = False
                tasks.extend(asyncio.create_task(guarded(fn)) for fn in (sample_voice, sample_model))
            elif action == "stop":
                await stop()
                await send("idle")
            else:
                await send("error", message="Invalid benchmark sequence.")
    finally:
        watcher.cancel()
        await asyncio.gather(watcher, return_exceptions=True)
        await stop()


@app.websocket("/metrics")
async def metrics(ws: WebSocket):
    if (ws.headers.get("origin") != origin or active.locked()
            or not secrets.compare_digest(ws.query_params.get("key", ""), token)):
        await ws.close()
        return
    async with active:
        await ws.accept()
        with contextlib.suppress(WebSocketDisconnect):
            await session(ws)


@app.post("/shutdown")
async def shutdown(request: Request):
    if not secrets.compare_digest(request.headers.get("authorization", ""), "Bearer " + token):
        raise HTTPException(403)
    request.app.state.server.should_exit = True
    return {"stopping": True}


def require_local_token(request):
    if (request.headers.get("origin") != origin
            or not secrets.compare_digest(request.headers.get("authorization", ""), "Bearer " + token)):
        raise HTTPException(403)


async def read_local_body(request, limit):
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > limit:
            raise HTTPException(413, "Request too large.")
        data.extend(chunk)
    return data


@app.post("/voice/command")
async def desktop_command(request: Request):
    require_local_token(request)
    try:
        data = json.loads(await read_local_body(request, 2400))
        if (not isinstance(data, dict) or set(data) != {"text", "preview"}
                or not isinstance(data["text"], str) or not 1 <= len(data["text"].strip()) <= 400
                or type(data["preview"]) is not bool):
            raise ValueError
    except (ValueError, TypeError):
        raise HTTPException(422, "Enter a command of up to 400 characters.") from None
    preview = data["preview"] or os.environ.get("JARVIS_ACTION_PREVIEW") == "1"
    return await asyncio.to_thread(desktop.run, data["text"], preview)


@app.post("/voice/study-window")
async def study_window(request: Request):
    require_local_token(request)
    name = (await read_local_body(request, 1200)).decode("utf-8")
    if Path(name).name != name or Path(name).suffix.lower() not in (".ppt", ".pptx", ".pdf"):
        raise HTTPException(422)
    desktop.study_file = name
    return {"ok": True}


@app.post("/voice/targets")
async def desktop_targets(request: Request):
    require_local_token(request)
    return [target.name for target in TARGETS]


@app.post("/voice/ready")
async def voice_ready(request: Request, background: BackgroundTasks):
    require_local_token(request)
    if not (voice_input.model_path / "model.bin").is_file():
        raise HTTPException(503, "Offline recognition is missing. Run Setup.cmd.")
    await asyncio.to_thread(command_input.recognize, bytes(16000))
    if not command_input.available:
        await asyncio.to_thread(voice_input.warm)
    if voice_output.installed:
        background.add_task(voice_output.render, "Ready.", "jarvis")
    background.add_task(warm_local)
    return {"output": voice_output.installed, "recognizer": voice_input.model_path.name}


def quick_command(text):
    # Only trust the lightweight decoder for a closed set. Dictation and
    # searches retain the larger decoder, including punctuation and numbers.
    words = re.sub(r"[^\w]+", " ", text.lower()).strip()
    command = re.sub(r"^(?:hey )?(?:wake up )?(?:jarvis|friday)(?: |$)", "", words)
    if not command:
        return words.startswith(("wake up ", "hey "))
    if re.fullmatch(r"wake up|(?:just )?(?:activate|open) (?:halo|holo) desk|"
                    r"(?:show|hide|open|list|close|display)(?: me)?(?: the| all| available| app| halo| task| voice)? (?:commands?|comments?|menu)|"
                    r"(?:spin|freeze|scan) model|(?:solid|wireframe) mode|next track|previous track|play pause|toggle mute|"
                    r"normal mode|background mode|go to sleep|switch off|shut down|power off|"
                    r"what time is it|what is the time|what is the date|time|date|hello|help|status|"
                    r"(?:draft|write|compose)(?: an?| the)? (?:email|e mail|mail|gmail|whats ?app message)|"
                    r"yes(?: confirm)?|confirm|cancel|no|volume (?:up|down)|"
                    r"stop(?: speaking)?|be quiet|systems? check|daily briefing|"
                    r"reset view|zoom in|zoom out|next model|previous model|rotate (?:left|right)", command):
        return True
    tail = re.sub(r"(?i)^(?:hey[ ,]+)?(?:wake up[ ,]+)?(?:jarvis|friday)\b[\s,.!?-]*", "", text)
    action = parse_command(tail)
    return bool(action and action.target and not action.query)


@app.post("/voice/recognize")
async def voice_recognize(request: Request):
    require_local_token(request)
    if request.headers.get("content-type") != "application/octet-stream":
        raise HTTPException(415)
    pcm = await read_local_body(request, 16000 * 2 * 16)
    if len(pcm) < 1600 or len(pcm) % 2:
        raise HTTPException(422, "Expected 16 kHz mono PCM16.")
    hint = request.query_params.get("hint")
    first = ""
    if hint == "stop" or len(pcm) <= 32000 * 4:
        first = await asyncio.to_thread(command_input.recognize, pcm)
        if quick_command(first):
            return {"text": first}
    if hint == "stop" and first and first.lower().strip(".! ") in {"stop", "stop speaking", "be quiet"}:
        return {"text": first}
    if quick_input and (hint == "stop" or len(pcm) <= 32000 * 3.6):
        fast = await asyncio.to_thread(quick_input.recognize, pcm)
        # If two independent local recognizers agree, skip the large decoder.
        agree = first and re.findall(r"\w+", first.lower()) == re.findall(r"\w+", fast.lower())
        # Use the punctuated transcript for near-identical short questions.
        # Never apply approximate matching to app actions or external requests.
        question = r"^(?:why|what|when|where|who|how)\b"
        similar = (re.match(question, first, re.I) and re.match(question, fast, re.I)
                   and not re.search(r"\d", first + fast)
                   and SequenceMatcher(None, first.lower(), fast.lower()).ratio() > .88)
        if hint == "stop" or quick_command(fast) or agree or similar:
            return {"text": fast}
    # Restore trailing silence for Whisper without waiting for it at the mic.
    async with speech_input_busy:
        text = await asyncio.to_thread(voice_input.recognize, pcm + bytes(8320), hint == "name")
    return {"text": text}


@app.post("/voice/speak")
async def voice_speak(request: Request):
    require_local_token(request)
    try:
        args = json.loads(await read_local_body(request, 1400))
        message, speaker = args["text"], args["voice"]
        if not isinstance(message, str) or not 1 <= len(message.strip()) <= 240 or speaker not in VOICES:
            raise ValueError
    except (ValueError, TypeError, KeyError):
        raise HTTPException(422, "Select a local voice and enter up to 240 characters.") from None
    if not voice_output.installed:
        raise HTTPException(503, "Offline voices are missing. Run Setup.cmd.")
    if voice_output.cached(message, speaker):
        audio = await asyncio.to_thread(voice_output.render, message, speaker)
    else:
        async with speech_output_busy:
            audio = await asyncio.to_thread(voice_output.render, message, speaker)
    return Response(audio, media_type="audio/wav", headers={"Cache-Control": "no-store"})


async def read_route_request(request):
    require_local_token(request)
    try:
        return RouteRequest.model_validate_json(await read_local_body(request, 14000))
    except ValidationError:
        raise HTTPException(422, "Check the routing mode and prompt length.") from None


@app.post("/routing/status")
async def routing_status(request: Request, background: BackgroundTasks):
    require_local_token(request)
    background.add_task(warm_local)
    return routing.snapshot()


@app.post("/routing/inspect")
async def routing_inspect(request: Request):
    item = await read_route_request(request)
    route, reason = routing.inspect(item)
    return {"route": route, "reason": reason}


async def stream_route(item):
    events = asyncio.Queue()

    async def generate():
        try:
            result = await routing.run(item, lambda text: events.put_nowait({"partial":text}))
            events.put_nowait({"final":result})
        finally:
            events.put_nowait(None)

    async with routing_busy:
        task = asyncio.create_task(generate())
        try:
            while (event := await events.get()) is not None:
                yield json.dumps(event) + "\n"
            await task
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)


@app.post("/routing/run")
async def routing_run(request: Request):
    item = await read_route_request(request)
    route, _ = routing.inspect(item)
    if route == "direct":
        return await routing.run(item)
    if active.locked() or routing_busy.locked():
        raise HTTPException(409, "The model is busy. Close the Performance lab or wait for your current request.")
    if request.headers.get("accept") == "application/x-ndjson":
        return StreamingResponse(stream_route(item), media_type="application/x-ndjson",
                                 headers={"Cache-Control":"no-store"})
    async with routing_busy:
        return await routing.run(item)


app.mount("/", StaticFiles(directory=Path(__file__).resolve().parents[1] / "dist", html=True))


async def main():
    global origin
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{sock.getsockname()[1]}"
        server = uvicorn.Server(uvicorn.Config(app, access_log=False, log_level="warning",
                                                ws_max_size=128, timeout_graceful_shutdown=4))
        app.state.server = server

        async def watch_parent():
            # Poll the Electron process directly, including when Python runs via the venv shim.
            with contextlib.suppress(psutil.NoSuchProcess):
                parent = psutil.Process(int(os.environ["JARVIS_PARENT"]))
                while parent.is_running():
                    await asyncio.sleep(.5)
            server.should_exit = True

        watcher = asyncio.create_task(watch_parent()) if "JARVIS_PARENT" in os.environ else None
        preload = None
        try:
            await inference.open()
            if server.should_exit:
                return
            # Launch the window immediately and overlap cold model loading with the intro.
            preload = asyncio.create_task(warm_local())
            task = asyncio.create_task(server.serve(sockets=[sock]))
            while not server.started and not task.done():
                await asyncio.sleep(.025)
            if server.started:
                print(f"{origin}/#{token}", flush=True)
            await task
        finally:
            if preload:
                preload.cancel()
                await asyncio.gather(preload, return_exceptions=True)
            if watcher:
                watcher.cancel()
            await inference.close()


if __name__ == "__main__":
    asyncio.run(main())

