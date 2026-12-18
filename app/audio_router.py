"""Audio output router for sending AI voice into virtual mic / speaker devices on Windows."""

from __future__ import annotations

import logging
import threading
from collections import deque
from dataclasses import dataclass

import numpy as np
import sounddevice as sd

from .config import OUTPUT_SAMPLE_RATE

log = logging.getLogger(__name__)

# Host APIs to avoid because they often require exclusive mode or fail on shared Windows endpoints.
_SKIP_HOSTAPIS = {"Windows WDM-KS"}


@dataclass(frozen=True)
class AudioDeviceInfo:
    id: int
    name: str
    hostapi: str
    channels: int
    default_samplerate: int
    is_virtual_cable: bool
    is_realtek_speaker: bool


def list_output_devices() -> list[AudioDeviceInfo]:
    """Return available Windows audio output devices, prioritizing MME / WASAPI."""
    hostapis = sd.query_hostapis()
    devices = sd.query_devices()

    # Prefer WASAPI first (full untruncated names, low latency), then MME, then DirectSound.
    # Deduplicate by 28-char prefix because MME truncates device names at 31 chars.
    priority = {"Windows WASAPI": 0, "MME": 1, "Windows DirectSound": 2}
    best_by_key: dict[str, tuple[int, AudioDeviceInfo]] = {}

    for idx, dev in enumerate(devices):
        if dev["max_output_channels"] <= 0:
            continue
        ha_name = hostapis[dev["hostapi"]]["name"]
        if ha_name in _SKIP_HOSTAPIS:
            continue

        name = dev["name"].strip()
        prio = priority.get(ha_name, 99)
        low_name = name.lower()
        key = low_name[:28]
        info = AudioDeviceInfo(
            id=idx,
            name=name,
            hostapi=ha_name,
            channels=min(int(dev["max_output_channels"]), 2),
            default_samplerate=int(dev["default_samplerate"] or 48000),
            is_virtual_cable=("cable input" in low_name or "vb-audio" in low_name or "voicemeeter" in low_name),
            is_realtek_speaker=("realtek" in low_name and "speaker" in low_name),
        )
        existing = best_by_key.get(key)
        if existing is None or prio < existing[0]:
            best_by_key[key] = (prio, info)

    result = [item[1] for item in best_by_key.values()]
    # Sort: Virtual Cable first, then Realtek Speaker (for Stereo Mix), then others alphabetically
    result.sort(key=lambda d: (not d.is_virtual_cable, not d.is_realtek_speaker, d.name.lower()))
    return result


def suggest_default_mic_output(devices: list[AudioDeviceInfo]) -> int | None:
    """Pick VB-Cable Input if installed, otherwise Realtek Speaker (for Stereo Mix), else default."""
    for d in devices:
        if d.is_virtual_cable:
            return d.id
    for d in devices:
        if d.is_realtek_speaker:
            return d.id
    try:
        default_out = sd.default.device[1]
        if any(d.id == default_out for d in devices):
            return int(default_out)
    except Exception:
        pass
    return devices[0].id if devices else None


def _resample_mono_float32(samples: np.ndarray, src_rate: int, dst_rate: int) -> np.ndarray:
    if src_rate == dst_rate or len(samples) == 0:
        return samples
    dst_len = max(1, int(round(len(samples) * dst_rate / src_rate)))
    x_old = np.linspace(0.0, 1.0, len(samples), endpoint=False)
    x_new = np.linspace(0.0, 1.0, dst_len, endpoint=False)
    return np.interp(x_new, x_old, samples).astype(np.float32)


class _DevicePlayer:
    """Thread-safe non-blocking audio stream player for a single output device."""

    def __init__(self, label: str) -> None:
        self._label = label
        self._lock = threading.Lock()
        self._queue: deque[np.ndarray] = deque()
        self._current_chunk: np.ndarray | None = None
        self._current_offset = 0
        self._stream: sd.OutputStream | None = None
        self._device_id: int | None = None
        self._samplerate: int = 48000
        self._channels: int = 2
        self._gain: float = 1.0

    @property
    def device_id(self) -> int | None:
        return self._device_id

    def set_gain(self, gain: float) -> None:
        self._gain = max(0.0, min(2.0, float(gain)))

    def open(self, device_id: int | None) -> None:
        self.close()
        if device_id is None:
            return
        dev = sd.query_devices(device_id)
        if dev["max_output_channels"] <= 0:
            raise ValueError(f"Device {device_id} is not an output device")

        samplerate = int(dev["default_samplerate"] or 48000)
        channels = min(int(dev["max_output_channels"]), 2)

        def callback(outdata: np.ndarray, frames: int, _time, status) -> None:
            if status:
                log.debug("%s audio status: %s", self._label, status)
            outdata.fill(0.0)
            written = 0
            gain = self._gain
            with self._lock:
                while written < frames:
                    if self._current_chunk is None:
                        if not self._queue:
                            break
                        self._current_chunk = self._queue.popleft()
                        self._current_offset = 0

                    avail = len(self._current_chunk) - self._current_offset
                    need = frames - written
                    take = min(avail, need)
                    if take > 0:
                        mono = self._current_chunk[self._current_offset : self._current_offset + take]
                        if gain != 1.0:
                            mono = np.clip(mono * gain, -1.0, 1.0)
                        for ch in range(channels):
                            outdata[written : written + take, ch] = mono
                        written += take
                        self._current_offset += take

                    if self._current_offset >= len(self._current_chunk):
                        self._current_chunk = None
                        self._current_offset = 0

        stream = sd.OutputStream(
            device=device_id,
            samplerate=samplerate,
            channels=channels,
            dtype="float32",
            blocksize=1024,
            callback=callback,
        )
        stream.start()
        self._stream = stream
        self._device_id = device_id
        self._samplerate = samplerate
        self._channels = channels
        log.info("%s output opened: [%d] %s (%d Hz, %d ch)", self._label, device_id, dev["name"], samplerate, channels)

    def enqueue_mono24k(self, mono_24k: np.ndarray, speed: float = 1.0) -> None:
        if self._stream is None or len(mono_24k) == 0:
            return
        # Changing the source rate shortens playback duration; this also raises pitch.
        effective_rate = int(OUTPUT_SAMPLE_RATE * speed)
        resampled = _resample_mono_float32(mono_24k, effective_rate, self._samplerate)
        with self._lock:
            self._queue.append(resampled)

    def clear(self) -> None:
        with self._lock:
            self._queue.clear()
            self._current_chunk = None
            self._current_offset = 0

    def close(self) -> None:
        self.clear()
        if self._stream is not None:
            try:
                self._stream.stop()
                self._stream.close()
            except Exception:
                log.debug("Error closing %s stream", self._label, exc_info=True)
            finally:
                self._stream = None
                self._device_id = None


class AudioRouter:
    """Routes 24 kHz PCM16 AI voice audio to the selected Mic Output and optional Monitor Output."""

    def __init__(self) -> None:
        self._mic = _DevicePlayer("MicOut")
        self._monitor = _DevicePlayer("Monitor")
        self._monitor_enabled = False
        self._monitor_device_id: int | None = None
        self._speech_speed = 1.0

    def configure(
        self,
        *,
        mic_device_id: int | None,
        monitor_enabled: bool = False,
        monitor_device_id: int | None = None,
        mic_gain: float = 1.0,
        monitor_gain: float = 0.8,
        speech_speed: float = 1.0,
    ) -> None:
        self._mic.set_gain(mic_gain)
        self._monitor.set_gain(monitor_gain)
        self._monitor_enabled = monitor_enabled
        self._monitor_device_id = monitor_device_id
        self._speech_speed = max(1.0, min(1.75, float(speech_speed)))

        if mic_device_id != self._mic.device_id:
            self._mic.open(mic_device_id)

        target_monitor = monitor_device_id if monitor_enabled else None
        if target_monitor != self._monitor.device_id:
            self._monitor.open(target_monitor)

    def enqueue_pcm24k(self, pcm_bytes: bytes) -> None:
        if not pcm_bytes:
            return
        samples = np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        self._mic.enqueue_mono24k(samples, self._speech_speed)
        if self._monitor_enabled:
            self._monitor.enqueue_mono24k(samples, self._speech_speed)

    def play_test_tone(self) -> None:
        """Play a short 2-tone chime so the user can verify Discord's input level meter."""
        sr = OUTPUT_SAMPLE_RATE
        t1 = np.linspace(0, 0.14, int(sr * 0.14), endpoint=False)
        t2 = np.linspace(0, 0.20, int(sr * 0.20), endpoint=False)
        fade1 = np.sin(np.pi * t1 / 0.14)
        fade2 = np.sin(np.pi * t2 / 0.20)
        tone = np.concatenate([
            (0.28 * np.sin(2 * np.pi * 523.25 * t1) * fade1),
            np.zeros(int(sr * 0.03)),
            (0.28 * np.sin(2 * np.pi * 659.25 * t2) * fade2),
        ]).astype(np.float32)
        self._mic.enqueue_mono24k(tone, self._speech_speed)
        if self._monitor_enabled:
            self._monitor.enqueue_mono24k(tone, self._speech_speed)

    def clear(self) -> None:
        self._mic.clear()
        self._monitor.clear()

    def close(self) -> None:
        self._mic.close()
        self._monitor.close()
