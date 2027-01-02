import asyncio
import time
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
from command_speech import CommandSpeech, detect_and_prepare, greeting, is_phantom, repair_transcript
from voice import VOICES, VOICE_HOME, VoiceOutput
from routing import RouteRequest, Router
from desktop_actions import DesktopActions, TARGETS, parse_command
from intent import ConversationContext, execute_intent, recognize_intent, validate_intent, StructuredIntent
from approval import ApprovalEngine
from delegation import DelegationManager
from doc_convert import converter_status
from doc_store import DocumentStore
from local_index import LocalRetrievalIndex
from messaging import LocalContactDirectory, ManualWindowAdapter, MessagingSession
from personal_memory import PersonalMemoryStore
from gesture_control import GestureControl
from input_actions import available_actions, execute_input_action
from office_tools import export_safe_copy, preview_file
from privacy import PrivacyBlacklist
from study_vision import describe, locate_element, stream_screen_answer, validate_crop

approvals = ApprovalEngine()
doc_store = DocumentStore()
local_index = LocalRetrievalIndex()
personal_memory = PersonalMemoryStore(Path(os.environ["JARVIS_MEMORY_FILE"]) if os.getenv("JARVIS_MEMORY_FILE") else None)
messaging = MessagingSession(ManualWindowAdapter("Gmail"), ManualWindowAdapter("WhatsApp"), LocalContactDirectory(), approvals=approvals)
delegation = DelegationManager(approvals=approvals)
gesture_control = GestureControl()


token = secrets.token_urlsafe(32)
inference = Inference()
speech = Speech()
_CPU_THREADS = min(8, max(4, (os.cpu_count() or 6) - 2))
quick_input = Speech(cpu_threads=4) if (HOME / "tiny.en" / "model.bin").is_file() else None
voice_input = Speech(VOICE_HOME / "small.en", cpu_threads=_CPU_THREADS) if (VOICE_HOME / "small.en" / "model.bin").is_file() else speech
voice_output = VoiceOutput()
command_input = CommandSpeech(VOICE_HOME / "parakeet")
routing = Router(inference)
desktop = DesktopActions()
conversation = ConversationContext()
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
    conversation.memory.clear(preserve_identity=False)
    conversation.reset()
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


@app.post("/voice/session")
async def voice_session(request: Request):
    require_local_token(request)
    try:
        data = json.loads(await read_local_body(request, 4096))
        action = data.get("action") if isinstance(data, dict) else None
        if action not in {"reset", "record_qa", "set_state", "status"}:
            raise ValueError
    except (ValueError, TypeError):
        raise HTTPException(422, "Invalid session request.") from None
    if action == "reset":
        conversation.reset()
        approvals.clear()
    elif action == "set_state":
        speaker = data.get("speaker")
        mode = data.get("workspaceMode")
        if speaker in {"jarvis", "friday"}:
            conversation.memory.set_speaker(speaker)
        if mode in {"normal", "halo", "standby"}:
            conversation.memory.set_workspace_mode(mode)
    elif action == "record_qa":
        question = data.get("question")
        answer = data.get("answer")
        speaker = data.get("speaker")
        if isinstance(question, str) and isinstance(answer, str) and question.strip() and answer.strip():
            conversation.memory.record_qa(question[:600], answer[:600], speaker if speaker in {"jarvis", "friday"} else None)
    return conversation.memory.snapshot()


@app.post("/voice/intent")
async def voice_intent(request: Request):
    require_local_token(request)
    try:
        data = json.loads(await read_local_body(request, 2400))
        if (not isinstance(data, dict) or not isinstance(data.get("text"), str)
                or not 1 <= len(data["text"].strip()) <= 400
                or not set(data).issubset({"text", "preview", "execute", "source"})):
            raise ValueError
        preview = bool(data.get("preview", True)) or os.environ.get("JARVIS_ACTION_PREVIEW") == "1"
        execute = bool(data.get("execute", False))
        source = data.get("source", "user_voice")
        if source not in {"user_voice", "user_text", "model_output", "document", "webpage"}:
            raise ValueError
    except (ValueError, TypeError):
        raise HTTPException(422, "Invalid intent request.") from None
    intent = recognize_intent(data["text"], conversation, source=source)
    result = {"intent": intent.model_dump()}
    if execute:
        result["execution"] = await dispatch_command(intent, preview)
    return result


@app.get("/voice/languages")
async def voice_languages(request: Request):
    require_local_token(request)
    from language_packs import probe_language_capabilities
    return await asyncio.to_thread(probe_language_capabilities)


@app.get("/screen/uia")
async def screen_uia(request: Request):
    require_local_token(request)
    from uia_reader import read_foreground_uia
    return await asyncio.to_thread(read_foreground_uia)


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
    if re.match(r"(?i)^(?:write|type)(?: this)? (?:in|into|on) notepad\b", data["text"].strip()):
        result = await asyncio.to_thread(execute_input_action, data["text"], preview)
        return result or {"kind":"clarify","message":"Say write in Notepad followed by the text."}
    intent = recognize_intent(data["text"], conversation, source="user_voice")
    if intent.intent_type == "camera_control":
        if intent.action == "camOn" and intent.parameters.get("predicted"):
            return {"kind":"clarify","message":"To start the camera, say Activate cam."}
        if intent.action in {"halo", "normal", "camOff", "camOn", "takePhoto"}:
            labels = {
                "halo": "Switching to Halo mode.",
                "camOn": "Activating camera.",
                "camOff": "Turning camera off.",
                "normal": "Returning to normal mode.",
                "takePhoto": "Taking a photo.",
            }
            return {"kind": "desk", "action": intent.action, "message": labels.get(intent.action, "")}
        return {"kind": "question"}
    if intent.intent_type == "voice_control":
        if intent.action in {"fullscreen", "exitFullscreen"}:
            return {
                "kind": "desk",
                "action": intent.action,
                "message": "Entering fullscreen." if intent.action == "fullscreen" else "Exiting fullscreen.",
            }
        return {"kind": "question"}
    if intent.intent_type == "system_info":
        return {"kind": "info", "message": intent.parameters.get("answer", "")}
    if intent.intent_type in {"question", "clarify"}:
        input_result = await asyncio.to_thread(execute_input_action, data["text"], preview)
        if input_result is not None:
            return input_result
    return await dispatch_command(intent, preview)


@app.post("/voice/vitals")
async def vitals(request: Request):
    require_local_token(request)
    battery = psutil.sensors_battery()
    return {"cpu": round(psutil.cpu_percent()), "ram": round(psutil.virtual_memory().percent),
            "battery": round(battery.percent) if battery else None,
            "plugged": battery.power_plugged if battery else None}


@app.post("/voice/gesture")
async def gesture_action(request: Request):
    require_local_token(request)
    try:
        data = json.loads(await read_local_body(request, 2400))
        preview = os.environ.get("JARVIS_ACTION_PREVIEW") == "1" or approvals.current() is not None
        message = await asyncio.to_thread(gesture_control.run, data, preview)
        return {"message": message}
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(422, "Invalid gesture action.") from None
    except Exception:
        gesture_control.release()
        raise HTTPException(503, "Gesture control unavailable.") from None


def picked_path(ticket):
    import hmac
    key = os.environ.get("JARVIS_PICKER_KEY", "")
    signature, _, path = ticket.partition(":")
    expected = hmac.digest(key.encode(), path.encode(), "sha256").hex()
    if not key or not signature.isascii() or not hmac.compare_digest(signature, expected):
        raise ValueError("Select a file with the desktop picker.")
    return path


@app.post("/docs/open")
async def docs_open(request: Request):
    require_local_token(request)
    try:
        body = json.loads(await read_local_body(request, 4096))
        ticket = body.get("path") if isinstance(body, dict) else None
        if not isinstance(ticket, str):
            raise ValueError("Select a local PDF, PPTX, or PPT file.")
        return await asyncio.to_thread(doc_store.register_path, picked_path(ticket))
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc)) from None
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


@app.get("/docs/converter")
async def docs_converter(request: Request):
    require_local_token(request)
    return converter_status()


@app.post("/docs/{grant_id}/parsed")
async def docs_parsed(grant_id: str, request: Request):
    require_local_token(request)
    try:
        return doc_store.get_parsed(grant_id)
    except KeyError as exc:
        raise HTTPException(404, str(exc)) from None


@app.post("/docs/{grant_id}/bytes")
async def docs_bytes(grant_id: str, request: Request):
    require_local_token(request)
    try:
        doc, data = await asyncio.to_thread(doc_store.get_bytes, grant_id)
        mime = "application/pdf" if doc.ext == ".pdf" or doc.converted else "application/octet-stream"
        return Response(data, media_type=mime, headers={"Cache-Control": "no-store"})
    except (KeyError, FileNotFoundError) as exc:
        raise HTTPException(404, str(exc)) from None


@app.post("/docs/{grant_id}/release")
async def docs_release(grant_id: str, request: Request):
    require_local_token(request)
    doc_store.release(grant_id)
    return {"released": True}


@app.post("/office/preview")
async def office_preview(request: Request):
    require_local_token(request)
    try:
        body = json.loads(await read_local_body(request, 4096))
        if not isinstance(body, dict) or not isinstance(body.get("path"), str):
            raise ValueError("Select a local file.")
        filter_text = str(body.get("filter", ""))[:120]
        return await asyncio.to_thread(preview_file, picked_path(body["path"]), filter_text)
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc)) from None
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


@app.post("/office/safe-copy")
async def office_safe_copy(request: Request):
    require_local_token(request)
    if os.environ.get("JARVIS_ACTION_PREVIEW") == "1":
        return {"saved": False, "preview": True, "message": "Preview only — no file copy written."}
    try:
        body = json.loads(await read_local_body(request, 4096))
        if not isinstance(body, dict) or not isinstance(body.get("path"), str):
            raise ValueError("Select a local file.")
        filter_text = str(body.get("filter", ""))[:120]
        return await asyncio.to_thread(export_safe_copy, picked_path(body["path"]), filter_text)
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc)) from None
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


@app.post("/study/locate")
async def study_locate(request: Request):
    require_local_token(request)
    hits = await asyncio.to_thread(PrivacyBlacklist().check_visible_windows)
    if any(h.get("foreground") for h in hits):
        raise HTTPException(403, f"Privacy Shield blocked screen annotation ({hits[0]['rule']}).")
    if active.locked() or routing_busy.locked():
        raise HTTPException(409, "Wait for the current model request to finish.")
    try:
        payload = json.loads(await read_local_body(request, 10_000_000))
        if not isinstance(payload, dict):
            raise ValueError
        query = str(payload.get("target", "")).strip()
        raw_image = str(payload.get("image", ""))
        if not 1 <= len(query) <= 160:
            raise ValueError("Specify what element to locate on screen.")
        if raw_image.startswith("data:image/png;base64,"):
            raw_image = raw_image[22:]
        import base64
        image = validate_crop(base64.b64decode(raw_image))
    except (ValueError, TypeError):
        raise HTTPException(422, "Invalid screen locate request.") from None
    if inference.client is None:
        raise HTTPException(503, "Local vision is unavailable.")
    async with routing_busy:
        try:
            return await locate_element(inference.client, image, query)
        except (httpx.HTTPError, KeyError, TypeError, ValueError):
            raise HTTPException(503, "Could not locate that element locally.") from None


@app.post("/voice/input-actions")
async def list_input_actions(request: Request):
    require_local_token(request)
    return {"actions": available_actions()}


def review_card(ticket, fields):
    now = int(time.time() * 1000)
    return {"id": ticket.id, "target": ticket.target, "summary": ticket.summary,
            "actionType": ticket.action_type, "parameters": fields, "risk": ticket.risk,
            "status": "pending", "source": ticket.source, "payloadDigest": ticket.payload_hash,
            "createdAt": now, "expiresAt": now + int(approvals.ttl_seconds * 1000)}


async def dispatch_command(intent, preview):
    if intent.intent_type == "approval":
        return {"kind":"clarify", "message":"Use the current review card to confirm."}
    if intent.intent_type == "ignored":
        return {"kind":"ignored", "message":""}
    if not preview and (intent.intent_type == "batch_app_control" and intent.action == "close"
                        or intent.requires_confirmation and intent.intent_type in {"app_control","correction"}):
        checked = intent.model_copy(update={"requires_confirmation":False})
        ok, reason = validate_intent(checked)
        if not ok:
            return {"kind":"clarify","message":reason}
        targets = checked.parameters.get("targets", checked.application or "").replace(",", " and ")
        summary = f"{checked.action.capitalize()} {targets}?"
        ticket = approvals.request("batch_close" if checked.intent_type == "batch_app_control" else "desktop_action",
                                   "Window control", {"intent":checked.model_dump_json()}, summary)
        return {"kind":"confirm","message":summary + " Say yes, confirm or cancel.",
                "review":review_card(ticket,{})}
    return await asyncio.to_thread(execute_intent, intent, desktop, preview, conversation)


@app.post("/voice/review")
async def review_draft(request: Request):
    require_local_token(request)
    try:
        draft = json.loads(await read_local_body(request, 8192))
        if not isinstance(draft, dict) or not all(isinstance(v, str) and v.strip() and len(v)<=800 for v in draft.values()):
            raise ValueError
        target = draft.pop("service")
        kind, fields = {"ChatGPT":("ai_prompt", {"content"}), "Claude":("ai_prompt", {"content"}),
                        "WhatsApp":("whatsapp_draft", {"recipient","content"}),
                        "Gmail":("email_draft", {"recipient","subject","content"})}[target]
        if target == "Gmail":
            for key in ("cc", "bcc"):
                if key in draft:
                    if not re.fullmatch(r"[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}", draft[key], re.I):
                        raise ValueError
                    fields.add(key)
            if any(ch in draft.get("subject", "") for ch in "\r\n"):
                raise ValueError
        if target == "Gmail" and (len(draft.get("subject", "")) > 400 or
                                  not re.fullmatch(r"[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}", draft.get("recipient", ""), re.I)):
            raise ValueError
        if target == "WhatsApp" and not re.fullmatch(r"[1-9]\d{7,14}", draft.get("recipient", "")):
            raise ValueError
        if set(draft)!=fields:
            raise ValueError
    except (KeyError,TypeError,ValueError):
        raise HTTPException(422, "Invalid draft.") from None
    summary = "Open a draft in the browser? Check the signed-in account and send manually. Draft details can appear in browser history." if "recipient" in fields else "Replace the clipboard with this prompt and open the provider for manual paste?"
    return review_card(approvals.request(kind,target,draft,summary),draft)


@app.post("/voice/decision")
async def review_decision(request: Request):
    require_local_token(request)
    try:
        body = json.loads(await read_local_body(request, 1024))
        nonce, text = body["id"], body["text"]
        if set(body) != {"id","text"} or not isinstance(nonce,str) or not nonce or not isinstance(text,str):
            raise ValueError
    except (KeyError,TypeError,ValueError):
        raise HTTPException(422) from None
    decision = approvals.respond(text, expected_id=nonce)
    item = decision.authorized_action
    if decision.outcome != "approved" or not item:
        return {"message":decision.message}
    if item.action_type in {"batch_close","desktop_action"}:
        command = StructuredIntent.model_validate_json(item.parameters["intent"])
        result = await asyncio.to_thread(execute_intent, command, desktop,
                                        os.environ.get("JARVIS_ACTION_PREVIEW")=="1", conversation)
        return {"message":result.get("message","Window request finished.")}
    return {"task":{"service":item.target, **item.parameters}}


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
    from faster_whisper.vad import get_vad_model
    await asyncio.to_thread(get_vad_model)
    await asyncio.to_thread(command_input.recognize, bytes(16000))
    if not command_input.available:
        await asyncio.to_thread(voice_input.warm)
    if voice_output.installed:
        # An uncached neutral phrase initializes the model. A cached cue
        # would leave the first personalized reply paying the startup cost.
        background.add_task(voice_output.render, "Ready.", "jarvis")
        for cue in ("Opening WhatsApp.", "Opening Calculator.", "Closing Calculator.", "Searching Google.", "Cancelled.", "Done."):
            for speaker in ("jarvis", "friday"):
                if voice_output.cached(cue, speaker):
                    background.add_task(voice_output.render, cue, speaker)
    background.add_task(warm_local)
    if quick_input and quick_input.model is None:
        background.add_task(quick_input.warm)
    return {"output": voice_output.installed, "recognizer": voice_input.model_path.name}


_WAKE_NAME = r"(?:jarvis|jervis|jarves|jar vis|jarvs|jaarvis|jarvest|jarvous|jarvish|jarviz|jharvis|charvis|jarvice|jarvys|jarbis|yarvis|friday|fri day|fryday|fridey|fright day|fraiday)"
_WAKE_PREFIX = rf"(?:(?:hey|hi|hello) )?(?:(?:wake|make|back|pick|take|break) up |wakeup |makeup )?{_WAKE_NAME}(?: (?:wake|make) up)?"
_STOP_PHRASES = {"stop", "stop speaking", "be quiet", "that s enough", "thats enough"}


def _normalize_words(text):
    return re.sub(r"[^\w]+", " ", text.lower()).strip()


def _strip_wake(text):
    words = _normalize_words(text)
    return re.sub(rf"^{_WAKE_PREFIX}(?: |$)", "", words).strip()


def is_destructive_command(text):
    """Flag commands that close apps, exit, silence, hide, or approve pending actions."""
    command = _strip_wake(text)
    if not command:
        return False
    return bool(re.match(
        r"^(?:(?:please|just) )?(?:close|quit|exit|shut down|switch off|power off|"
        r"mute(?: the)? (?:mic|microphone|mike)|background mode|hide (?:jarvis|friday|window)|"
        r"return to background|yes(?: confirm)?|confirm)(?:\b|$)",
        command,
    ))


def _is_stop_phrase(text):
    words = re.sub(r" (?:jarvis|jervis|jarves|friday|fri day|fryday)$", "", _strip_wake(text))
    words = re.sub(r"^(?:please|just) | (?:please|now)$", "", words)
    return words in _STOP_PHRASES or words in {"stop talking", "stop it", "quiet", "enough", "shut up"}


def quick_command(text):
    # Only trust the lightweight decoder for a closed set. Dictation and
    # searches retain the larger decoder, including punctuation and numbers.
    words = _normalize_words(text)
    if not words:
        return False
    if re.fullmatch(_WAKE_PREFIX, words):
        return True
    command = _strip_wake(text)
    if not command:
        return False
    if re.fullmatch(r"wake up|(?:just )?(?:activate|open|start|switch to) (?:halo|holo|hollow|hallow|hello|entity) ?(?:desk|mode)|"
                    r"(?:halo|holo|hallow|hello|entity) (?:desk|mode)|"
                    r"(?:activate|open|enable|start|turn on) (?:the )?(?:cam|camera)|(?:cam|camera) on|"
                    r"(?:deactivate|exit|close|disable) (?:halo|holo|hallow|entity) ?(?:desk|mode)|"
                    r"(?:deactivate|disable|exit|close|stop|turn off) (?:the )?(?:cam|camera)|(?:cam|camera) off|"
                    r"(?:show|sho|sure|shore|so|showed|hide|open|list|close|display|dismiss)(?: me)?(?: all)?(?: the| my| your)?(?: available| app| halo| task| voice| gesture)? (?:commands?|comments?|menu|guide)|"
                    r"show (?:apps|tasks)|(?:command|voice) list|commands?|"
                    r"skip opening|skip intro|skip startup|next track|previous track|play pause|toggle mute|"
                    r"study screen|show study panel|snap (?:left|right)|(?:un)?lock (?:the )?panel|center panel|reset (?:layout|workspace)|"
                    r"gesture tools|radial menu|air canvas|air keyboard|air mouse|presentation mode|media gestures|model gestures|window gestures|physics sandbox|air calculator|air synth|air theremin|gesture macros|desk gestures|"
                    r"capsule mode|floating capsule|exit capsule|guide mode|hint mode|act mode|show companion|hide companion|what happened|step history|clear highlights|open notes|reading desk|close notes|"
                    r"train gestures|gesture practice|practice gestures|right hand|left hand|calibrate (?:reach|hands)|"
                    r"show (?:keyboard|mouse) commands|show wireframe|solid model|(?:start|pause) turntable|(?:tilt|roll) model|"
                    r"(?:fine|standard|draft) layers|(?:light|standard|strong|solid) infill|zoom (?:into|out of) model|"
                    r"open model library|sample part|previous part|next part|rotate (?:left|right)|reset model|"
                    r"full ?screen|remove full ?screen|exit full ?screen|take (?:a )?(?:photo|picture|selfie)(?: of me)?|"
                    r"scroll (?:up|down|left|right|to top|to bottom)|page (?:up|down)|copy|paste|cut|undo|redo|select all|save|refresh|reload|new tab|close tab|reopen tab|next tab|previous tab|zoom (?:in|out|reset)|"
                    r"print preview|preview print|start simulation|cancel (?:print|simulation)|"
                    r"close panels|pause gestures|resume gestures|read (?:it )?back|close study|repeat(?: that)?|say again|"
                    r"speak (?:slower|faster)|back to normal speed|keep it short|make it shorter|explain(?: it)? more simply|explain in detail|"
                    r"switch to (?:jarvis|friday)|forget that|start over|clear conversation|"
                    r"normal mode|switch to normal mode|background mode|go to sleep|sleep|standby|stand by|"
                    r"switch off|shut down|power off|mute (?:mic|microphone|mike|the microphone)|"
                    r"(?:what is|what s|whats) (?:the |our )?(?:current |local )?time(?: is it| now| here| right now)?|"
                    r"what time is it(?: now| here| right now)?|time|date|help|status|"
                    r"(?:what is|what s|whats) (?:to ?day(?: is| s)?|the) (?:date|day)|what (?:day|weekday)(?: of (?:the )?week)? is (?:it|today)(?: today)?|"
                    r"(?:what (?:day|date) (?:is|was|will it be) )?(?:tomorrow|yesterday)(?:(?: is| s)? (?:date|day))?|"
                    r"(?:what )?(?:day after tomorrow|day before yesterday)|"
                    r"(?:what )?(?:this|next|last) (?:month|year)|"
                    r"what (?:month|year) (?:is it|are we in)|"
                    r"(?:hide|show|sho|sure|shore|so|showed) (?:camera|preview)|retry camera|restart camera|"
                    r"(?:draft|write|compose|new)(?: a| an| the)?(?: new| fresh| quick)? (?:email|e mail|mail|gmail|whats ?app message)|"
                    r"yes(?: confirm(?: it)?| confirmed| please)?|yeah confirm|ok confirm|okay confirm|confirm(?: yes| it)?|go ahead|proceed|do it|cancel|no|"
                    r"(?:increase|decrease|raise|lower) volume|turn (?:up|down)(?: the)? volume|"
                    r"volume (?:up|down|higher|lower)|(?:mute|unmute)(?: audio| sound| system)?|"
                    r"(?:next|previous|last|skip) (?:track|song)|(?:resume|play|pause) music|"
                    r"stop(?: speaking)?|be quiet|systems? check|daily briefing", command):
        return True
    tail = re.sub(
        rf"(?i)^(?:(?:hey|hi|hello)[ ,]+)?(?:wake up[ ,]+)?{_WAKE_NAME}\b[\s,.!?-]*(?:wake up\b[\s,.!?-]*)?",
        "",
        text,
    )
    action = parse_command(tail)
    return bool(action and action.target and not action.query)


def early_command(text, interrupt=False):
    """Only accept bounded intents from the provisional local decoder."""
    if not text or is_phantom(text):
        return False
    if interrupt:
        return _is_stop_phrase(text)
    if re.fullmatch(_WAKE_PREFIX, _normalize_words(text)):
        return True
    command = _strip_wake(text)
    return bool(re.fullmatch(
        r"(?:show|open|display|list)(?: me)?(?: the)? (?:commands?|menu|guide|routines|notes|game room|mission control)|"
        r"(?:open|launch) (?:calculator|notepad|whats ?app|google|chrome|youtube|chat ?gpt|gmail|claude)|"
        r"(?:activate |open )?(?:halo|holo) desk|normal mode|(?:open )?reading desk|"
        r"(?:what is|what s|whats) (?:today s|the) (?:date|day|time)|what time is it|"
        r"system check|systems check|daily briefing|time|date|stop(?: speaking| talking)?|be quiet", command))


def consensus_query(text):
    # Longer natural questions and web queries can exceed the short-command
    # window just by including the wake phrase. Never guess a query or number.
    command = _strip_wake(text)
    return bool(re.match(r"^(?:search (?:google|youtube) for|what|why|how|when|where|who) [a-z]", command)
                and not re.search(r"\d|(?:^| )(?:confirm|send|type|delete|close|open|approve)(?: |$)", command))


def _canonical_wake(text):
    words = _normalize_words(text)
    if re.search(rf"\b(?:jarvis|jervis|jarves|jar vis|jarvs|jaarvis|jarvest|jarvous|jarvish|jarviz|jharvis|charvis|jarvice|jarvys|jarbis|yarvis)\b", words):
        return "jarvis"
    if re.search(rf"\b(?:friday|fri day|fryday|fridey|fright day|fraiday)\b", words):
        return "friday"
    return ""


def query_key(text):
    # Compare the wake phrase separately using canonical speaker name. Preserve
    # punctuation and symbols inside the query itself, e.g. C++ and C differ.
    text = text.casefold().strip(" .?!")
    start = re.search(r"\b(?:search (?:google|youtube) for|what|why|how|when|where|who) ", text)
    if not start:
        return "", text
    return _canonical_wake(text[:start.start()]), text[start.start():]


def consensus_match(first, other):
    """Agree on safe queries across CTC + Whisper without fuzzing digits, symbols, or wake agents."""
    if not (first and other and consensus_query(first) and consensus_query(other)):
        return False
    w1, q1 = query_key(first)
    w2, q2 = query_key(other)
    if w1 != w2:
        return False
    if q1 == q2:
        return True
    # Never fuzz-match digits, code/math operators, or technical symbols (C++, C#, 3.14).
    if re.search(r"[\d+#=/\\*^%$@&<>]", q1 + q2):
        return False
    t1, t2 = re.findall(r"[a-z]+", q1), re.findall(r"[a-z]+", q2)
    if len(t1) != len(t2) or len(t1) < 3:
        return False
    # Require identical leading intent/verb phrase before comparing content words.
    prefix_len = 3 if t1[:2] == ["search", "google"] or t1[:2] == ["search", "youtube"] else 1
    if t1[:prefix_len] != t2[:prefix_len]:
        return False
    if SequenceMatcher(None, " ".join(t1), " ".join(t2)).ratio() < 0.92:
        return False
    for a, b in zip(t1[prefix_len:], t2[prefix_len:]):
        if a == b:
            continue
        if len(a) < 5 or len(b) < 5 or SequenceMatcher(None, a, b).ratio() < 0.80:
            return False
    return True


@app.post("/voice/recognize")
async def voice_recognize(request: Request, response: Response):
    require_local_token(request)
    if request.headers.get("content-type") != "application/octet-stream":
        raise HTTPException(415)
    pcm = await read_local_body(request, 16000 * 2 * 16)
    if len(pcm) < 1600 or len(pcm) % 2:
        raise HTTPException(422, "Expected 16 kHz mono PCM16.")
    ignored = {"text": "", "ignored": True}
    t0 = time.perf_counter()
    def tag(decoder_name, t_vad_end, result):
        response.headers["X-Jarvis-Vad-Ms"] = str(round((t_vad_end - t0) * 1000, 1))
        response.headers["X-Jarvis-Decode-Ms"] = str(round((time.perf_counter() - t_vad_end) * 1000, 1))
        response.headers["X-Jarvis-Decoder"] = decoder_name
        return result
    # Run rumble removal, Silero VAD, denoising and normalization in one shared pass across all decoders.
    prepared = await asyncio.to_thread(detect_and_prepare, pcm, True, 1600, 3200)
    t_vad = time.perf_counter()
    if prepared is None:
        return tag("none", t_vad, ignored)
    hint = request.query_params.get("hint")
    vocabulary = {"halo": True} if hint == "halo" and len(pcm) <= 32000 * 3 else {}
    if hint in ("early", "early-stop"):
        if len(pcm) > 4 * 32000:
            return tag("early", t_vad, ignored)
        candidate = repair_transcript(await asyncio.to_thread(command_input.recognize_audio, prepared))
        return tag("early", t_vad, {"text": candidate} if early_command(candidate, hint == "early-stop") else ignored)
    name_hint = hint == "name"
    is_draft = hint == "draft"
    def clean(raw):
        return raw if is_draft else repair_transcript(raw)
    first = ""
    extended = quick_input is not None and hint in (None, "name") and 32000 * 3.3 < len(pcm) <= 32000 * 6
    if hint == "stop" or len(pcm) <= 32000 * 4 or extended:
        first = clean(await asyncio.to_thread(command_input.recognize_audio, prepared))
        if (hint == "stop" or len(pcm) <= 32000 * 4) and not is_phantom(first) and (_is_stop_phrase(first) if hint == "stop" else quick_command(first)):
            return tag("parakeet", t_vad, {"text": first})
    if extended and consensus_query(first) and not is_phantom(first):
        other = clean(await asyncio.to_thread(quick_input.recognize_audio, prepared, name_hint))
        if not is_phantom(other) and consensus_match(first, other):
            return tag("consensus", t_vad, {"text": other, "decoder": "consensus"})
    if quick_input and (hint == "stop" or len(pcm) <= 32000 * 3.6):
        fast = clean(await asyncio.to_thread(quick_input.recognize_audio, prepared, name_hint, **vocabulary))
        if is_phantom(fast):
            fast = ""
        # If two independent local recognizers agree, skip the large decoder.
        agree = bool(first and re.findall(r"\w+", first.lower()) == re.findall(r"\w+", fast.lower()))
        # Use the punctuated transcript for near-identical short questions.
        # Never apply approximate matching to app actions or external requests.
        question = r"^(?:why|what|when|where|who|how)\b"
        similar = (re.match(question, first, re.I) and re.match(question, fast, re.I)
                   and not re.search(r"\d", first + fast)
                   and SequenceMatcher(None, first.lower(), fast.lower()).ratio() > .88)
        # Whisper often guesses "hello" for an indistinct clip. Require an
        # independent greeting before letting it trigger a spoken reply.
        if greeting(fast) and greeting(first):
            return tag("tiny", t_vad, {"text": fast})
        if greeting(fast) and not first and command_input.available:
            return tag("tiny", t_vad, ignored)
        # Never execute a destructive command from a single uncorroborated tiny.en guess.
        if fast and is_destructive_command(fast) and command_input.available and not agree:
            fast = ""
        # If Parakeet and tiny.en strongly disagree on a non-empty command clip,
        # escalate to small.en (much stronger on accented English) instead of trusting a wild guess.
        clash = bool(first and fast) and SequenceMatcher(None, first.lower(), fast.lower()).ratio() < 0.50
        if hint == "stop":
            if fast and (_is_stop_phrase(fast) or (agree and quick_command(fast))):
                return tag("tiny", t_vad, {"text": fast})
        elif fast and (agree or similar or consensus_match(first, fast) or (quick_command(fast) and (not clash or re.fullmatch(_WAKE_PREFIX, _normalize_words(fast))))):
            return tag("tiny", t_vad, {"text": fast})
    async with speech_input_busy:
        text = clean(await asyncio.to_thread(voice_input.recognize_audio, prepared, name_hint, **vocabulary))
    if is_phantom(text):
        return tag("small", t_vad, ignored)
    if greeting(text) and command_input.available and not greeting(first):
        return tag("small", t_vad, ignored)
    return tag("small", t_vad, {"text": text})


@app.post("/voice/speak")
async def voice_speak(request: Request):
    require_local_token(request)
    try:
        args = json.loads(await read_local_body(request, 1400))
        message, speaker = args["text"], args["voice"]
        speed = float(args.get("speed", 1.0))
        if (not isinstance(message, str) or not 1 <= len(message.strip()) <= 240
                or speaker not in VOICES or not 0.75 <= speed <= 1.35):
            raise ValueError
    except (ValueError, TypeError, KeyError):
        raise HTTPException(422, "Select a local voice and enter up to 240 characters.") from None
    if not voice_output.installed:
        raise HTTPException(503, "Offline voices are missing. Run Setup.cmd.")
    t0 = time.perf_counter()
    hit = voice_output.cached(message, speaker, speed)
    if hit:
        audio = await asyncio.to_thread(voice_output.render, message, speaker, speed)
    else:
        async with speech_output_busy:
            audio = await asyncio.to_thread(voice_output.render, message, speaker, speed)
    synth_ms = round((time.perf_counter() - t0) * 1000, 1)
    return Response(audio, media_type="audio/wav", headers={
        "Cache-Control": "no-store",
        "X-Jarvis-Synth-Ms": str(synth_ms),
        "X-Jarvis-Cache": "hit" if hit else "miss",
    })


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


@app.post("/study/diagram")
async def study_diagram(request: Request):
    require_local_token(request)
    if active.locked() or routing_busy.locked():
        raise HTTPException(409, "Wait for the current model request to finish.")
    try:
        image = validate_crop(await read_local_body(request, 7_000_000))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    if inference.client is None:
        raise HTTPException(503, "Local vision is unavailable. Describe the diagram manually.")
    async with routing_busy:
        try:
            description = await describe(inference.client, image)
        except (httpx.HTTPError, KeyError, TypeError, ValueError):
            raise HTTPException(503, "Local vision unavailable. Check qwen3-vl:2b or enter a description.") from None
    return {"description": description}


@app.post("/study/ask")
async def study_ask(request: Request):
    require_local_token(request)
    if active.locked() or routing_busy.locked():
        raise HTTPException(409, "Wait for the current model request to finish.")
    try:
        payload = json.loads(await read_local_body(request, 10_000_000))
        if not isinstance(payload, dict):
            raise ValueError("Invalid request.")
        question = str(payload.get("question", "")).strip()
        raw_image = str(payload.get("image", ""))
        history = payload.get("history", [])
        if not 1 <= len(question) <= 600:
            raise ValueError("Enter a question of up to 600 characters.")
        if raw_image.startswith("data:image/png;base64,"):
            raw_image = raw_image[22:]
        import base64
        image = validate_crop(base64.b64decode(raw_image))
        if not isinstance(history, list):
            history = []
    except (ValueError, TypeError):
        raise HTTPException(422, "Invalid screen study request.") from None
    if inference.client is None:
        raise HTTPException(503, "Local vision is unavailable.")

    async def stream():
        events = asyncio.Queue()

        async def generate():
            try:
                answer = await stream_screen_answer(
                    inference.client,
                    image,
                    question,
                    history=history,
                    on_delta=lambda partial: events.put_nowait({"partial": partial}),
                )
                events.put_nowait({"final": answer})
            except (httpx.HTTPError, KeyError, TypeError, ValueError):
                events.put_nowait({"error": "Local vision unavailable. Verify qwen3-vl:2b is installed."})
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

    return StreamingResponse(stream(), media_type="application/x-ndjson", headers={"Cache-Control": "no-store"})


@app.post("/index/status")
async def index_status(request: Request):
    require_local_token(request)
    return local_index.status()


@app.post("/index/private")
async def index_private(request: Request):
    require_local_token(request)
    body = json.loads(await read_local_body(request, 1024))
    local_index.private_mode = bool(body.get("enabled", False))
    return local_index.status()


@app.post("/index/add")
async def index_add(request: Request):
    require_local_token(request)
    body = json.loads(await read_local_body(request, 2_000_000))
    doc_id = str(body.get("docId", "")).strip()[:80]
    title = str(body.get("title", "Untitled")).strip()[:160]
    course = str(body.get("course", "general")).strip()[:80]
    scope = str(body.get("scope", "document"))
    pages = body.get("pages", [])
    if not doc_id or not isinstance(pages, list):
        raise HTTPException(422, "Invalid index request.")
    return await asyncio.to_thread(local_index.index_document, doc_id, title, course, pages, scope=scope)


@app.post("/index/search")
async def index_search(request: Request):
    require_local_token(request)
    body = json.loads(await read_local_body(request, 4096))
    query = str(body.get("query", "")).strip()[:400]
    course = body.get("course")
    doc_id = body.get("docId")
    mode = "lexical" if body.get("mode") == "lexical" else "hybrid"
    return await asyncio.to_thread(
        local_index.search, query,
        course=str(course) if course else None,
        doc_id=str(doc_id) if doc_id else None,
        top_k=max(1, min(10, int(body.get("topK", 5)))),
        mode=mode,
    )


@app.post("/index/delete")
async def index_delete(request: Request):
    require_local_token(request)
    body = json.loads(await read_local_body(request, 1024))
    return await asyncio.to_thread(local_index.delete_source, str(body.get("docId", "")))


@app.post("/index/rebuild")
async def index_rebuild(request: Request):
    require_local_token(request)
    return await asyncio.to_thread(local_index.rebuild_all)


@app.post("/index/clear")
async def index_clear(request: Request):
    require_local_token(request)
    return await asyncio.to_thread(local_index.clear_all)


@app.post("/memory/remember")
async def memory_remember(request: Request):
    require_local_token(request)
    body = json.loads(await read_local_body(request, 4096))
    if local_index.private_mode and body.get("scope") != "session":
        return {"ok": False, "error": "Private mode allows session preferences only."}
    return personal_memory.remember(
        str(body.get("text", "")),
        category=str(body.get("category", "preference"))[:40],
        scope="session" if body.get("scope") == "session" else "saved",
        explicit_approval=body.get("explicitApproval") is True,
        ttl_days=int(body["ttlDays"]) if body.get("ttlDays") else None,
    )


@app.post("/memory/recall")
async def memory_recall(request: Request):
    require_local_token(request)
    body = json.loads(await read_local_body(request, 2048))
    return {"items": personal_memory.recall(str(body.get("query", "")))}


@app.post("/memory/forget")
async def memory_forget(request: Request):
    require_local_token(request)
    body = json.loads(await read_local_body(request, 1024))
    return personal_memory.forget(str(body.get("target", "")))


@app.post("/messaging/status")
async def messaging_status(request: Request):
    require_local_token(request)
    return {
        "gmail": messaging.adapters["Gmail"].capabilities(),
        "whatsapp": messaging.adapters["WhatsApp"].capabilities(),
        "history": messaging.history,
    }


@app.post("/delegation/providers")
async def delegation_providers(request: Request):
    require_local_token(request)
    return {"providers": delegation.registry()}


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
            gesture_control.release()
            await inference.close()


if __name__ == "__main__":
    asyncio.run(main())
