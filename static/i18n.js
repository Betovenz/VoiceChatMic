(() => {
  const STORAGE_KEY = 'voicechatmic_ui_lang';
  const DICT = {
    'พิมพ์แชทให้ AI พูดออกช่องไมค์แทนคุณ': 'Type chat for AI to speak through your virtual microphone',
    'ยังไม่เชื่อมต่อ': 'Disconnected',
    '⚙️ ตั้งค่าไมค์ / เสียง': '⚙️ Mic & Audio Settings',
    'เชื่อมต่อ AI': 'Connect AI',
    '🎭 เสียงและโหมดการพูด': '🎭 Voice & Speaking Mode',
    'โหมดการทำงาน': 'Operating Mode',
    'เสียง AI': 'AI Voice',
    'เพิ่มความเร็วแล้วเสียงจะสูงขึ้นเล็กน้อย': 'Higher speeds slightly raise voice pitch',
    'โมเดลเสียง (สลับได้หากติดลิมิต)': 'Voice Model (switch if rate-limited)',
    'บุคลิก / คำสั่ง AI (โหมดช่วยตอบ)': 'AI Persona / System Instructions',
    'กำลังตรวจสอบ...': 'Checking...',
    'บันทึก': 'Save',
    '🔊 ช่องทางเสียงเข้าไมค์': '🔊 Virtual Mic Routing',
    '↻ รีเฟรช': '↻ Refresh',
    'ส่งเสียง AI ออกที่อุปกรณ์ (เพื่อเข้าไมค์)': 'Output Device (Route to Mic)',
    'เปิดเสียง AI ซ้ำออกหูฟัง/ลำโพง (ปิดไว้เป็นค่าเริ่มต้น)': 'Monitor AI voice on headphones/speakers (off by default)',
    'หูฟัง / ลำโพงสำหรับฟังเอง': 'Headphones / Speaker Monitor',
    '🔔 ทดสอบเสียงเข้าไมค์': '🔔 Test Mic Audio',
    '🎧 วิธีตั้งค่าให้เสียงเข้าไมค์ Discord': '🎧 Discord Virtual Mic Setup Guide',
    'VoiceChatMic — พิมพ์ให้ AI พูดเข้าไมค์': 'VoiceChatMic — Text-to-Speech Virtual Mic',
    'พูดตามที่พิมพ์ (Speak Exact)': 'Speak Exact Text',
    'ให้ AI ช่วยตอบแทน (AI Reply)': 'AI Reply Assistant',
    'ความเร็วเสียง AI (': 'AI Speech Speed (',
    'ความดังเสียงเข้าไมค์ (': 'Mic Output Volume (',
    'ความดังฟังเอง (': 'Monitor Volume (',
    'ใช้ได้ทันที (Stereo Mix):': 'Instant Setup (Stereo Mix):',
    'ส่งเสียง AI ออกที่อุปกรณ์': 'Route AI output to',
    'ด้านซ้าย ให้เลือก': 'on the left, then select',
    'อุปกรณ์รับข้อมูล': 'Input Device',
    'ให้เลือก': 'and choose',
    'แนะนำที่สุด (แยกเสียงขาด 100%):': 'Recommended (100% Isolated Audio):',
    '(ฟรี) แล้วเลือก': '(Free), then select',
    'ที่นี่ และเลือก': 'here and choose',
    '▶️ เล่นเสียงจาก YouTube / TikTok': '▶️ Play YouTube / TikTok Audio',
    'เปิดเล่น': 'Play',
    'หยุด': 'Stop',
    'เสียงจากตัวเล่นเป็นเสียงของ Chrome: ใช้ Stereo Mix ใน Discord โดยให้ Chrome ออกอุปกรณ์เดียวกับที่ Stereo Mix รับ หรือกำหนด Chrome ให้ออก CABLE Input แล้วเลือก CABLE Output ใน Discord': 'Player audio comes from Chrome: route Chrome to the same device as Stereo Mix, or set Chrome output to CABLE Input and pick CABLE Output in Discord.',
    'พร้อมใช้งาน!': 'Ready!',
    'พิมพ์ข้อความด้านล่างแล้วกด': 'Type a message below and click',
    'เพื่อส่ง': 'to send',
    'AI จะแปลงข้อความเป็นเสียงพูดและส่งออกไปยังอุปกรณ์เสียงที่เลือกไว้ทันที': 'AI will convert your text to speech and route it to the selected audio device immediately.',
    '👋 สวัสดีครับ': '👋 Hello!',
    '🎙️ ได้ยินไหม': '🎙️ Can you hear me?',
    '⏳ แป๊บนะ': '⏳ One moment',
    '👍 โอเคเลย': '👍 Sounds good',
    '😂 ฮ่าๆ': '😂 Haha',
    '🚶 ขอตัวสักครู่': '🚶 BRB',
    '⏹ หยุดพูด': '⏹ Stop Speaking',
    'ส่งเสียง 🔊': 'Speak 🔊',
  };
  const PH = {
    'วาง Gemini API Key เพื่อเปลี่ยน/ตั้งค่าใหม่': 'Paste Gemini API Key to update',
    'วางลิงก์ YouTube หรือ TikTok ที่นี่': 'Paste YouTube or TikTok URL here',
    'พิมพ์ข้อความที่ต้องการให้ AI พูดแทน... (Enter เพื่อส่ง, Shift+Enter ขึ้นบรรทัดใหม่)': 'Type message for AI to speak... (Enter to send, Shift+Enter for newline)',
  };
  const origT = new WeakMap();
  const origP = new WeakMap();
  let lang = localStorage.getItem(STORAGE_KEY) === 'th' ? 'th' : 'en';
  let applying = false;

  function translateTree(root) {
    applying = true;
    try {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const tag = n.parentElement?.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') continue;
        if (!origT.has(n)) origT.set(n, n.nodeValue);
        const raw = origT.get(n);
        const tr = raw.trim();
        if (tr && lang === 'en' && DICT[tr]) n.nodeValue = raw.replace(tr, DICT[tr]);
        else if (lang === 'th') n.nodeValue = raw;
      }
      root.querySelectorAll('input[placeholder], textarea[placeholder]').forEach((el) => {
        if (!origP.has(el)) origP.set(el, el.getAttribute('placeholder') || '');
        const raw = origP.get(el);
        el.setAttribute('placeholder', lang === 'en' && PH[raw] ? PH[raw] : raw);
      });
    } finally {
      applying = false;
    }
  }

  function applyLang(next) {
    lang = next === 'th' ? 'th' : 'en';
    localStorage.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
    translateTree(document.body);
    const th = document.getElementById('vcm-lang-th');
    const en = document.getElementById('vcm-lang-en');
    if (th && en) {
      th.style.background = lang === 'th' ? '#3b82f6' : 'transparent';
      th.style.color = lang === 'th' ? '#fff' : '#94a3b8';
      en.style.background = lang === 'en' ? '#3b82f6' : 'transparent';
      en.style.color = lang === 'en' ? '#fff' : '#94a3b8';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const hdr = document.querySelector('header, h1, body > div');
    if (hdr && !document.getElementById('vcm-lang-toggle')) {
      const box = document.createElement('div');
      box.id = 'vcm-lang-toggle';
      box.style.cssText = 'display:inline-flex;background:#0f172a;border:1px solid #334155;border-radius:8px;padding:2px;gap:2px;float:right;';
      box.innerHTML =
        '<button type="button" id="vcm-lang-th" style="border:none;padding:4px 8px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;">TH</button>' +
        '<button type="button" id="vcm-lang-en" style="border:none;padding:4px 8px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;">ENG</button>';
      hdr.appendChild(box);
      document.getElementById('vcm-lang-th').addEventListener('click', () => applyLang('th'));
      document.getElementById('vcm-lang-en').addEventListener('click', () => applyLang('en'));
    }
    applyLang(lang);
    new MutationObserver(() => {
      if (!applying && lang === 'en') translateTree(document.body);
    }).observe(document.body, { childList: true, subtree: true });
  });
})();
