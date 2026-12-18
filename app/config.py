"""Configuration for VoiceChatMic."""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

GOOGLE_API_KEY: str = os.getenv("GOOGLE_API_KEY", "").strip()
GEMINI_LIVE_MODEL: str = os.getenv("GEMINI_LIVE_MODEL", "gemini-3.1-flash-live-preview").strip()

LIVE_MODELS: list[str] = [
    "gemini-3.1-flash-live-preview",
    "gemini-2.5-flash-native-audio-latest",
]

OUTPUT_SAMPLE_RATE = 24_000

VOICES: list[str] = [
    "Aoede",
    "Kore",
    "Leda",
    "Zephyr",
    "Puck",
    "Charon",
    "Fenrir",
    "Orus",
]
DEFAULT_VOICE = "Aoede"

SPEAK_EXACT_INSTRUCTION = """คุณคือกระบอกเสียง (Text-to-Speech) ให้กับผู้ใช้
กติกาเด็ดขาด:
- เมื่อได้รับข้อความจากผู้ใช้ ให้อ่านออกเสียงข้อความนั้นตรงตามตัวอักษรทันทีด้วยน้ำเสียงที่เป็นธรรมชาติ
- ห้ามตอบคำถาม ห้ามสนทนา ห้ามทักทายเพิ่ม ห้ามพูดคำว่า "ได้เลย" หรือคำเกริ่นนำใดๆ
- ห้ามแปลภาษา เว้นแต่ข้อความนั้นเป็นภาษานั้นอยู่แล้ว
- พูดจบประโยคแล้วหยุดทันที"""

DEFAULT_AI_REPLY_INSTRUCTION = """คุณคือตัวแทนเสียงของผู้ใช้ในห้องคุยเสียง (เช่น Discord)
กติกา:
- ตอบกลับแทนผู้ใช้สั้นๆ กระชับ เป็นธรรมชาติ เหมือนคนคุยกันจริงๆ (ไม่เกิน 1-2 ประโยค)
- ห้ามใช้สัญลักษณ์ bullet หรือ emoji เพราะทุกอย่างจะถูกอ่านออกเสียง
- ใช้ภาษาเดียวกับที่ผู้ใช้พิมพ์มา"""
