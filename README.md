# VoiceChatMic

Python web utility that synthesizes AI speech via **Gemini TTS** and routes audio output through a virtual microphone cable (**VB-Cable**) for live voice chat applications.

## Features

- **Gemini TTS Synthesis:** Converts text prompts into natural-sounding speech (`app/gemini_tts.py`).
- **Virtual Mic Routing:** Routes generated audio to VB-Cable input/output devices (`app/audio_router.py`).
- **Web Control Panel:** Local web interface (`static/index.html`, `static/app.js`) for managing voices and playback.

## Getting Started

1. Install **VB-Cable** virtual audio driver (Windows).
2. Copy `.env.example` to `.env` (or create `.env` with your `GEMINI_API_KEY`).
3. Install Python dependencies and run the app:

```bash
pip install -r requirements.txt
python -m app.main
```
