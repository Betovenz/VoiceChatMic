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
  };
  const origT = new WeakMap();
  let lang = localStorage.getItem(STORAGE_KEY) === 'th' ? 'th' : 'en';

  function applyLang(next) {
    lang = next === 'th' ? 'th' : 'en';
    localStorage.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const tag = n.parentElement?.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') continue;
      if (!origT.has(n)) origT.set(n, n.nodeValue);
      const raw = origT.get(n);
      const tr = raw.trim();
      if (tr && lang === 'en' && DICT[tr]) n.nodeValue = raw.replace(tr, DICT[tr]);
      else if (lang === 'th') n.nodeValue = raw;
    }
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
  });
})();
