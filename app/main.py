"""FastAPI server for VoiceChatMic — Type-to-Speak AI Voice into Windows Mic Channel."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
import re
import sys
from dataclasses import asdict

from fastapi import Body, FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .audio_router import AudioRouter, list_output_devices, suggest_default_mic_output
from . import config as cfg
from .config import (
    BASE_DIR,
    DEFAULT_AI_REPLY_INSTRUCTION,
    DEFAULT_VOICE,
    GEMINI_LIVE_MODEL,
    LIVE_MODELS,
    SPEAK_EXACT_INSTRUCTION,
    VOICES,
)
from .gemini_tts import GeminiVoiceEngine

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

logging.basicConfig(
    level=logging.INFO, format="%(asctime)s  %(levelname)-7s %(name)-16s  %(message)s"
)
log = logging.getLogger("voicechatmic")

STATIC_DIR = BASE_DIR / "static"

app = FastAPI(title="VoiceChatMic", docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Shared audio router so test-tone & active WebSocket session share the same output streams cleanly
audio_router = AudioRouter()


@app.on_event("shutdown")
async def _on_shutdown() -> None:
    audio_router.close()


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/devices")
async def api_devices() -> JSONResponse:
    devices = list_output_devices()
    suggested = suggest_default_mic_output(devices)
    return JSONResponse(
        {
            "devices": [asdict(d) for d in devices],
            "suggestedMicDeviceId": suggested,
        }
    )


def _mask_key(key: str) -> str:
    if len(key) <= 8:
        return "*" * len(key)
    return f"{key[:4]}...{key[-4:]}"


def _save_api_key_to_env(new_key: str) -> None:
    env_path = BASE_DIR / ".env"
    content = env_path.read_text(encoding="utf-8") if env_path.exists() else ""
    if re.search(r"^GOOGLE_API_KEY=.*$", content, flags=re.MULTILINE):
        content = re.sub(r"^GOOGLE_API_KEY=.*$", f"GOOGLE_API_KEY={new_key}", content, flags=re.MULTILINE)
    else:
        if content and not content.endswith("\n"):
            content += "\n"
        content += f"GOOGLE_API_KEY={new_key}\n"
    env_path.write_text(content, encoding="utf-8")
    os.environ["GOOGLE_API_KEY"] = new_key
    cfg.GOOGLE_API_KEY = new_key


@app.get("/api/config")
async def api_config() -> JSONResponse:
    devices = list_output_devices()
    suggested = suggest_default_mic_output(devices)
    return JSONResponse(
        {
            "voices": VOICES,
            "defaultVoice": DEFAULT_VOICE,
            "apiKeyConfigured": bool(cfg.GOOGLE_API_KEY),
            "apiKeyMasked": _mask_key(cfg.GOOGLE_API_KEY) if cfg.GOOGLE_API_KEY else "",
            "model": GEMINI_LIVE_MODEL,
            "models": LIVE_MODELS if GEMINI_LIVE_MODEL in LIVE_MODELS else [GEMINI_LIVE_MODEL, *LIVE_MODELS],
            "speakExactInstruction": SPEAK_EXACT_INSTRUCTION,
            "aiReplyInstruction": DEFAULT_AI_REPLY_INSTRUCTION,
            "devices": [asdict(d) for d in devices],
            "suggestedMicDeviceId": suggested,
        }
    )


@app.post("/api/apikey")
async def api_save_apikey(payload: dict = Body(default={})) -> JSONResponse:
    new_key = str(payload.get("apiKey", "") or "").strip()
    if not new_key:
        return JSONResponse({"ok": False, "error": "กรุณากรอก API Key"}, status_code=400)
    _save_api_key_to_env(new_key)
    return JSONResponse({"ok": True, "apiKeyConfigured": True, "apiKeyMasked": _mask_key(new_key)})


@app.post("/api/audio/config")
async def api_audio_config(payload: dict = Body(default={})) -> JSONResponse:
    try:
        audio_router.configure(
            mic_device_id=payload.get("micDeviceId"),
            monitor_enabled=bool(payload.get("monitorEnabled", False)),
            monitor_device_id=payload.get("monitorDeviceId"),
            mic_gain=float(payload.get("micGain", 1.0)),
            monitor_gain=float(payload.get("monitorGain", 0.8)),
            speech_speed=float(payload.get("speechSpeed", 1.0)),
        )
        return JSONResponse({"ok": True})
    except Exception as exc:
        log.warning("Failed configuring audio: %s", exc)
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=400)


@app.post("/api/audio/test")
async def api_audio_test(payload: dict = Body(default={})) -> JSONResponse:
    try:
        audio_router.configure(
            mic_device_id=payload.get("micDeviceId"),
            monitor_enabled=bool(payload.get("monitorEnabled", False)),
            monitor_device_id=payload.get("monitorDeviceId"),
            mic_gain=float(payload.get("micGain", 1.0)),
            monitor_gain=float(payload.get("monitorGain", 0.8)),
            speech_speed=float(payload.get("speechSpeed", 1.0)),
        )
        audio_router.play_test_tone()
        return JSONResponse({"ok": True})
    except Exception as exc:
        log.warning("Audio test failed: %s", exc)
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=400)


@app.post("/api/audio/stop")
async def api_audio_stop() -> JSONResponse:
    audio_router.clear()
    return JSONResponse({"ok": True})


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    try:
        raw_start = await ws.receive_text()
        start_msg = json.loads(raw_start)
    except Exception:
        await ws.close()
        return

    if start_msg.get("type") != "start":
        await ws.send_json({"type": "error", "message": "ต้องส่งข้อความ start ก่อน"})
        await ws.close()
        return

    api_key = str(start_msg.get("apiKey", "") or "").strip() or cfg.GOOGLE_API_KEY
    if not api_key:
        await ws.send_json({"type": "error", "message": "ยังไม่ได้ตั้งค่า Google API Key กรุณาใส่ในช่องตั้งค่า"})
        await ws.close()
        return

    voice = start_msg.get("voice", DEFAULT_VOICE)
    if voice not in VOICES:
        voice = DEFAULT_VOICE

    model = str(start_msg.get("model", "") or "").strip() or GEMINI_LIVE_MODEL

    mode = start_msg.get("mode", "speak_exact")
    custom_prompt = str(start_msg.get("systemPrompt", "") or "").strip()
    if mode == "speak_exact":
        system_prompt = SPEAK_EXACT_INSTRUCTION
        temperature = 0.2
    else:
        system_prompt = custom_prompt or DEFAULT_AI_REPLY_INSTRUCTION
        temperature = 0.7

    try:
        audio_router.configure(
            mic_device_id=start_msg.get("micDeviceId"),
            monitor_enabled=bool(start_msg.get("monitorEnabled", False)),
            monitor_device_id=start_msg.get("monitorDeviceId"),
            mic_gain=float(start_msg.get("micGain", 1.0)),
            monitor_gain=float(start_msg.get("monitorGain", 0.8)),
            speech_speed=float(start_msg.get("speechSpeed", 1.0)),
        )
    except Exception as exc:
        await ws.send_json({"type": "error", "message": f"เปิดอุปกรณ์เสียงไม่ได้: {exc}"})
        await ws.close()
        return

    engine = GeminiVoiceEngine(
        api_key=api_key,
        model=model,
        system_prompt=system_prompt,
        voice=voice,
        temperature=temperature,
    )

    try:
        async with engine:
            async def pump_engine() -> None:
                speaking = False
                async for ev in engine.events():
                    if ev.kind == "audio":
                        if not speaking:
                            speaking = True
                            await ws.send_json({"type": "speaking", "active": True})
                        audio_router.enqueue_pcm24k(ev.data)  # type: ignore[arg-type]
                    elif ev.kind == "transcript":
                        await ws.send_json({"type": "transcript", "text": ev.data})
                    elif ev.kind == "turn_complete":
                        speaking = False
                        await ws.send_json({"type": "speaking", "active": False})
                        await ws.send_json({"type": "turn_complete"})
                    elif ev.kind == "ready":
                        await ws.send_json({"type": "ready"})
                    elif ev.kind == "reconnecting":
                        await ws.send_json({"type": "reconnecting"})
                    elif ev.kind == "error":
                        await ws.send_json({"type": "error", "message": str(ev.data)})
                        return

            pump_task = asyncio.create_task(pump_engine())
            try:
                while True:
                    raw = await ws.receive_text()
                    msg = json.loads(raw)
                    mtype = msg.get("type")

                    if mtype == "speak":
                        text = str(msg.get("text", "") or "").strip()
                        if not text:
                            continue
                        audio_router.clear()
                        if mode == "speak_exact":
                            prompt_text = f"พูดข้อความนี้: {text}"
                        else:
                            prompt_text = text
                        await engine.send_text(prompt_text)

                    elif mtype == "stop_audio":
                        audio_router.clear()
                        await ws.send_json({"type": "speaking", "active": False})

                    elif mtype == "audio_config":
                        try:
                            audio_router.configure(
                                mic_device_id=msg.get("micDeviceId"),
                                monitor_enabled=bool(msg.get("monitorEnabled", False)),
                                monitor_device_id=msg.get("monitorDeviceId"),
                                mic_gain=float(msg.get("micGain", 1.0)),
                                monitor_gain=float(msg.get("monitorGain", 0.8)),
                                speech_speed=float(msg.get("speechSpeed", 1.0)),
                            )
                        except Exception as exc:
                            await ws.send_json({"type": "error", "message": f"ตั้งค่าเสียงไม่สำเร็จ: {exc}"})

                    elif mtype == "stop":
                        break
            except WebSocketDisconnect:
                pass
            finally:
                pump_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await pump_task
    except Exception as exc:
        log.exception("WebSocket session error")
        with contextlib.suppress(Exception):
            await ws.send_json({"type": "error", "message": str(exc)})
