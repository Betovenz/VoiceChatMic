"""Gemini Live voice synthesis engine adapted for text-to-speech chat control."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from typing import AsyncIterator

from google import genai
from google.genai import types
from websockets.exceptions import ConnectionClosed

log = logging.getLogger(__name__)

_CLOSED_ERRORS = (ConnectionClosed, ConnectionError, asyncio.CancelledError)


@dataclass(frozen=True)
class EngineEvent:
    kind: str  # "ready" | "audio" | "transcript" | "turn_complete" | "reconnecting" | "error"
    data: bytes | str = ""


class GeminiVoiceEngine:
    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        system_prompt: str,
        voice: str,
        language_code: str = "th-TH",
        temperature: float = 0.3,
    ) -> None:
        self._client = genai.Client(
            api_key=api_key,
            http_options={"api_version": "v1alpha"},
        )
        self._model = model
        self._handle: str | None = None
        self._closing = False
        self._reconnect_wanted = False
        self._base = dict(
            response_modalities=["AUDIO"],
            temperature=temperature,
            system_instruction=types.Content(
                role="user", parts=[types.Part(text=system_prompt)]
            ),
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice)
                ),
                language_code=language_code,
            ),
            output_audio_transcription=types.AudioTranscriptionConfig(),
        )
        self._cm = None
        self._session = None

    def _build_config(self) -> types.LiveConnectConfig:
        return types.LiveConnectConfig(**self._base)

    async def _open(self) -> None:
        self._cm = self._client.aio.live.connect(
            model=self._model, config=self._build_config()
        )
        self._session = await self._cm.__aenter__()

    async def _shutdown(self, *exc_info) -> None:
        if self._cm is None:
            return
        try:
            await self._cm.__aexit__(*exc_info)
        except Exception:
            log.debug("Failed closing Gemini Live session", exc_info=True)
        finally:
            self._cm = None
            self._session = None

    async def _reconnect(self) -> bool:
        await self._shutdown(None, None, None)
        for attempt in range(3):
            try:
                await self._open()
                log.info("Reconnected Gemini Live session (attempt %d)", attempt + 1)
                return True
            except Exception:
                log.warning("Reconnect attempt %d failed", attempt + 1, exc_info=True)
                await asyncio.sleep(0.5 * (attempt + 1))
        return False

    async def __aenter__(self) -> "GeminiVoiceEngine":
        await self._open()
        return self

    async def __aexit__(self, *exc_info) -> None:
        self._closing = True
        await self._shutdown(*exc_info)

    async def send_text(self, text: str) -> None:
        if self._session is None:
            return
        await self._session.send_realtime_input(text=text)

    async def events(self) -> AsyncIterator[EngineEvent]:
        if self._session is None:
            raise RuntimeError("Enter context manager before calling events()")

        yield EngineEvent("ready")

        while True:
            try:
                async for msg in self._session.receive():
                    resumption = getattr(msg, "session_resumption_update", None)
                    if resumption and resumption.resumable and resumption.new_handle:
                        self._handle = resumption.new_handle

                    if getattr(msg, "go_away", None) is not None:
                        self._reconnect_wanted = True

                    sc = getattr(msg, "server_content", None)
                    if sc is None:
                        continue

                    if sc.model_turn and sc.model_turn.parts:
                        for part in sc.model_turn.parts:
                            inline = getattr(part, "inline_data", None)
                            if inline and inline.data:
                                yield EngineEvent("audio", inline.data)

                    out_t = getattr(sc, "output_transcription", None)
                    if out_t and out_t.text:
                        yield EngineEvent("transcript", out_t.text)

                    if sc.turn_complete:
                        yield EngineEvent("turn_complete")

                if self._closing:
                    return
                if self._reconnect_wanted:
                    self._reconnect_wanted = False
                    yield EngineEvent("reconnecting")
                    if not await self._reconnect():
                        yield EngineEvent("error", "ไม่สามารถต่อสาย Gemini Live กลับได้")
                        return
                    yield EngineEvent("ready")

            except _CLOSED_ERRORS as exc:
                if self._closing:
                    return
                err_str = str(exc)
                if "1011" in err_str or "exhausted" in err_str.lower() or "quota" in err_str.lower():
                    yield EngineEvent(
                        "error",
                        f"ติดลิมิตชั่วคราวต่อนาทีของ {self._model} ({err_str}) — รอสักครู่แล้วกดเชื่อมต่อใหม่ หรือสลับไปใช้โมเดลอื่นในตั้งค่าได้เลยครับ",
                    )
                    return
                if self._handle:
                    yield EngineEvent("reconnecting")
                    if await self._reconnect():
                        yield EngineEvent("ready")
                        continue
                yield EngineEvent("error", f"การเชื่อมต่อหลุด: {err_str}")
                return
            except Exception as exc:
                log.exception("Unexpected error in GeminiVoiceEngine")
                yield EngineEvent("error", str(exc))
                return
