const el = {
  statusPill: document.getElementById("statusPill"),
  statusText: document.getElementById("statusText"),
  toggleSettingsBtn: document.getElementById("toggleSettingsBtn"),
  settingsDrawer: document.getElementById("settingsDrawer"),
  connectBtn: document.getElementById("connectBtn"),
  modeSelect: document.getElementById("modeSelect"),
  voiceSelect: document.getElementById("voiceSelect"),
  speechSpeed: document.getElementById("speechSpeed"),
  speechSpeedVal: document.getElementById("speechSpeedVal"),
  modelSelect: document.getElementById("modelSelect"),
  personaField: document.getElementById("personaField"),
  personaInput: document.getElementById("personaInput"),
  routingHint: document.getElementById("routingHint"),
  mediaLinkInput: document.getElementById("mediaLinkInput"),
  playMediaBtn: document.getElementById("playMediaBtn"),
  stopMediaBtn: document.getElementById("stopMediaBtn"),
  mediaPlayer: document.getElementById("mediaPlayer"),
  mediaPlayerStatus: document.getElementById("mediaPlayerStatus"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  apiKeyStatusText: document.getElementById("apiKeyStatusText"),
  toggleApiKeyBtn: document.getElementById("toggleApiKeyBtn"),
  saveApiKeyBtn: document.getElementById("saveApiKeyBtn"),
  micDeviceSelect: document.getElementById("micDeviceSelect"),
  micGain: document.getElementById("micGain"),
  micGainVal: document.getElementById("micGainVal"),
  monitorToggle: document.getElementById("monitorToggle"),
  monitorOptions: document.getElementById("monitorOptions"),
  monitorDeviceSelect: document.getElementById("monitorDeviceSelect"),
  monitorGain: document.getElementById("monitorGain"),
  monitorGainVal: document.getElementById("monitorGainVal"),
  refreshDevicesBtn: document.getElementById("refreshDevicesBtn"),
  testAudioBtn: document.getElementById("testAudioBtn"),
  testAudioStatus: document.getElementById("testAudioStatus"),
  chatArea: document.getElementById("chatArea"),
  welcomeBanner: document.getElementById("welcomeBanner"),
  quickPhrases: document.getElementById("quickPhrases"),
  chatForm: document.getElementById("chatForm"),
  chatInput: document.getElementById("chatInput"),
  sendBtn: document.getElementById("sendBtn"),
  stopAudioBtn: document.getElementById("stopAudioBtn"),
};

let ws = null;
let connected = false;
let connecting = false;
let pendingQueue = [];
let currentAiBubble = null;
let currentAiText = "";

function setStatus(state, text) {
  el.statusPill.dataset.state = state;
  el.statusText.textContent = text;
}

function addSystemMessage(text) {
  if (el.welcomeBanner) el.welcomeBanner.remove();
  const row = document.createElement("div");
  row.className = "msg-row system";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;
  row.appendChild(bubble);
  el.chatArea.appendChild(row);
  el.chatArea.scrollTop = el.chatArea.scrollHeight;
}

function addUserMessage(text) {
  if (el.welcomeBanner) el.welcomeBanner.remove();
  const row = document.createElement("div");
  row.className = "msg-row user";

  const meta = document.createElement("div");
  meta.className = "msg-meta";
  meta.textContent = `คุณพิมพ์ (${new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })})`;

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;

  const actions = document.createElement("div");
  actions.className = "msg-actions";
  const replayBtn = document.createElement("button");
  replayBtn.type = "button";
  replayBtn.className = "replay-btn";
  replayBtn.textContent = "🔊 พูดซ้ำ";
  replayBtn.addEventListener("click", () => sendSpeech(text, false));
  actions.appendChild(replayBtn);

  row.append(meta, bubble, actions);
  el.chatArea.appendChild(row);
  el.chatArea.scrollTop = el.chatArea.scrollHeight;
}

function appendAiTranscript(chunk) {
  if (el.welcomeBanner) el.welcomeBanner.remove();
  if (!currentAiBubble) {
    const row = document.createElement("div");
    row.className = "msg-row ai";

    const meta = document.createElement("div");
    meta.className = "msg-meta";
    meta.textContent = `AI พูดออกไมค์ (${el.voiceSelect.value})`;

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    row.append(meta, bubble);
    el.chatArea.appendChild(row);
    currentAiBubble = bubble;
    currentAiText = "";
  }
  currentAiText += chunk;
  currentAiBubble.textContent = currentAiText;
  el.chatArea.scrollTop = el.chatArea.scrollHeight;
}

function finalizeAiBubble() {
  currentAiBubble = null;
  currentAiText = "";
}

function trustedHost(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}

function getMediaEmbed(urlText) {
  let url;
  try {
    url = new URL(urlText.trim());
  } catch {
    throw new Error("กรุณาวางลิงก์ YouTube หรือ TikTok ที่ถูกต้อง");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("ลิงก์ต้องขึ้นต้นด้วย https:// หรือ http://");
  }

  const host = url.hostname.toLowerCase();
  if (host === "youtu.be" || trustedHost(host, "youtube.com")) {
    let videoId = "";
    if (host === "youtu.be") videoId = url.pathname.split("/").filter(Boolean)[0] || "";
    else if (url.pathname === "/watch") videoId = url.searchParams.get("v") || "";
    else videoId = url.pathname.match(/^\/(?:shorts|live|embed)\/([^/?]+)/)?.[1] || "";
    if (!/^[\w-]{11}$/.test(videoId)) {
      throw new Error("ลิงก์ YouTube นี้ไม่พบรหัสวิดีโอ หรือรูปแบบลิงก์ยังไม่รองรับ");
    }
    return {
      platform: "youtube",
      title: "YouTube",
      src: `https://www.youtube.com/embed/${videoId}?autoplay=1&playsinline=1&rel=0`,
    };
  }

  if (trustedHost(host, "tiktok.com")) {
    const videoId = url.pathname.match(/\/video\/(\d+)/)?.[1];
    if (!videoId) {
      if (["vm.tiktok.com", "vt.tiktok.com", "t.tiktok.com"].includes(host) || /^\/t\//.test(url.pathname)) {
        return { platform: "external", title: "TikTok", src: url.href };
      }
      throw new Error("กรุณาใช้ลิงก์วิดีโอ TikTok แบบเต็มที่มี /video/ ตามด้วยหมายเลขวิดีโอ");
    }
    return {
      platform: "tiktok",
      title: "TikTok",
      src: `https://www.tiktok.com/player/v1/${videoId}?autoplay=1&controls=1&volume_control=1&description=1&music_info=1`,
    };
  }

  throw new Error("รองรับเฉพาะลิงก์ YouTube และ TikTok");
}

function playMediaLink() {
  try {
    const media = getMediaEmbed(el.mediaLinkInput.value);
    if (media.platform === "external") {
      window.open(media.src, "_blank", "noopener,noreferrer");
      el.mediaPlayer.replaceChildren();
      el.mediaPlayer.hidden = true;
      el.mediaPlayerStatus.textContent = "เปิดลิงก์ TikTok สั้นในแท็บใหม่แล้ว; เสียงจะออกตามอุปกรณ์เสียงของ Chrome";
      el.stopMediaBtn.disabled = true;
      return;
    }
    const frame = document.createElement("iframe");
    frame.src = media.src;
    frame.title = `${media.title} player`;
    frame.dataset.platform = media.platform;
    frame.allow = "autoplay; encrypted-media; picture-in-picture; web-share";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.allowFullscreen = true;
    el.mediaPlayer.replaceChildren(frame);
    el.mediaPlayer.hidden = false;
    el.mediaPlayerStatus.textContent = `กำลังเปิดตัวเล่น ${media.title} — เสียงออกตามอุปกรณ์เสียงของ Chrome`;
    el.stopMediaBtn.disabled = false;
  } catch (error) {
    el.mediaPlayer.replaceChildren();
    el.mediaPlayer.hidden = true;
    el.mediaPlayerStatus.textContent = error.message;
    el.stopMediaBtn.disabled = true;
  }
}

function stopMediaLink() {
  el.mediaPlayer.replaceChildren();
  el.mediaPlayer.hidden = true;
  el.mediaPlayerStatus.textContent = "หยุดเล่นแล้ว";
  el.stopMediaBtn.disabled = true;
}

function getAudioPayload() {
  const micVal = el.micDeviceSelect.value;
  const monVal = el.monitorDeviceSelect.value;
  return {
    micDeviceId: micVal !== "" ? Number(micVal) : null,
    monitorEnabled: el.monitorToggle.checked,
    monitorDeviceId: monVal !== "" ? Number(monVal) : null,
    micGain: Number(el.micGain.value),
    monitorGain: Number(el.monitorGain.value),
    speechSpeed: Number(el.speechSpeed.value),
  };
}

function savePrefs() {
  localStorage.setItem("vcm_prefs", JSON.stringify({
    mode: el.modeSelect.value,
    voice: el.voiceSelect.value,
    model: el.modelSelect.value,
    micDeviceId: el.micDeviceSelect.value,
    monitorDeviceId: el.monitorDeviceSelect.value,
    micGain: el.micGain.value,
    monitorGain: el.monitorGain.value,
    speechSpeed: el.speechSpeed.value,
  }));
}

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem("vcm_prefs") || "{}");
  } catch {
    return {};
  }
}

function populateDevices(devices, suggestedId) {
  const prefs = loadPrefs();
  const prevMic = el.micDeviceSelect.value || prefs.micDeviceId || (suggestedId != null ? String(suggestedId) : "");
  const prevMon = el.monitorDeviceSelect.value || prefs.monitorDeviceId || "";

  el.micDeviceSelect.innerHTML = "";
  el.monitorDeviceSelect.innerHTML = "";

  for (const d of devices) {
    let tag = "";
    if (d.is_virtual_cable) tag = " ⭐ (แนะนำ: Virtual Cable)";
    else if (d.is_realtek_speaker) tag = " 🎯 (ใช้กับ Stereo Mix)";

    const opt1 = document.createElement("option");
    opt1.value = String(d.id);
    opt1.textContent = `${d.name}${tag} [${d.hostapi}]`;
    el.micDeviceSelect.appendChild(opt1);

    const opt2 = document.createElement("option");
    opt2.value = String(d.id);
    opt2.textContent = `${d.name} [${d.hostapi}]`;
    el.monitorDeviceSelect.appendChild(opt2);
  }

  if (prevMic && [...el.micDeviceSelect.options].some((o) => o.value === prevMic)) {
    el.micDeviceSelect.value = prevMic;
  }
  if (prevMon && [...el.monitorDeviceSelect.options].some((o) => o.value === prevMon)) {
    el.monitorDeviceSelect.value = prevMon;
  }

  const virtualCable = devices.some((d) => d.is_virtual_cable);
  el.routingHint.textContent = virtualCable
    ? "พบ Virtual Cable: เลือก CABLE Input ที่นี่ และเลือก CABLE Output เป็นไมค์ใน Discord เพื่อไม่ให้เสียงบอทออกลำโพง"
    : "ไม่พบ Virtual Cable: หากใช้ Stereo Mix ให้เลือก Stereo Mix เป็นไมค์ใน Discord และอย่าปิดเสียง/ลดเสียงอุปกรณ์เอาต์พุตที่เลือกไว้ หากไม่ต้องการให้เสียงบอทออกลำโพง ให้ติดตั้ง VB-CABLE ก่อน";
}

async function init() {
  const res = await fetch("/api/config");
  const cfg = await res.json();
  const prefs = loadPrefs();

  for (const v of cfg.voices) {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = v;
    el.voiceSelect.appendChild(opt);
  }
  el.voiceSelect.value = prefs.voice && cfg.voices.includes(prefs.voice) ? prefs.voice : cfg.defaultVoice;

  if (prefs.speechSpeed) el.speechSpeed.value = prefs.speechSpeed;
  el.speechSpeedVal.textContent = `${Number(el.speechSpeed.value).toFixed(2)}×`;

  for (const m of (cfg.models || [cfg.model])) {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m === cfg.model ? `${m} (ค่าเริ่มต้น)` : m;
    el.modelSelect.appendChild(opt);
  }
  el.modelSelect.value = prefs.model && (cfg.models || []).includes(prefs.model) ? prefs.model : cfg.model;

  if (prefs.mode) el.modeSelect.value = prefs.mode;
  el.personaField.hidden = el.modeSelect.value !== "ai_reply";
  el.personaInput.value = cfg.aiReplyInstruction;

  if (prefs.micGain) {
    el.micGain.value = prefs.micGain;
    el.micGainVal.textContent = `${Math.round(Number(prefs.micGain) * 100)}%`;
  }
  if (prefs.monitorGain) {
    el.monitorGain.value = prefs.monitorGain;
    el.monitorGainVal.textContent = `${Math.round(Number(prefs.monitorGain) * 100)}%`;
  }
  // Never restore speaker monitoring from an old preference. AI audio should
  // go to the mic route only unless the user explicitly enables monitoring.
  el.monitorToggle.checked = false;
  el.monitorOptions.hidden = true;

  populateDevices(cfg.devices, cfg.suggestedMicDeviceId);

  if (cfg.apiKeyConfigured) {
    el.apiKeyStatusText.textContent = `ตั้งค่าแล้ว (${cfg.apiKeyMasked})`;
    el.apiKeyStatusText.style.color = "var(--success)";
  } else {
    el.apiKeyStatusText.textContent = "ยังไม่ได้ตั้งค่า";
    el.apiKeyStatusText.style.color = "var(--danger)";
    setStatus("error", "ไม่พบ GOOGLE_API_KEY");
    addSystemMessage("กรุณาใส่ Google API Key ในช่องตั้งค่าก่อนใช้งาน");
  }
}

function connect() {
  if (ws && (connected || connecting)) return;
  connecting = true;
  setStatus("connecting", "กำลังเชื่อมต่อ AI...");
  el.connectBtn.textContent = "กำลังต่อ...";
  el.connectBtn.disabled = true;

  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${proto}//${location.host}/ws`);

  ws.onopen = () => {
    ws.send(JSON.stringify({
      type: "start",
      apiKey: el.apiKeyInput.value.trim(),
      voice: el.voiceSelect.value,
      model: el.modelSelect.value,
      mode: el.modeSelect.value,
      systemPrompt: el.personaInput.value,
      ...getAudioPayload(),
    }));
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === "ready") {
      connected = true;
      connecting = false;
      setStatus("ready", "พร้อมพูด");
      el.connectBtn.textContent = "ตัดการเชื่อมต่อ";
      el.connectBtn.disabled = false;
      el.connectBtn.classList.remove("btn-primary");
      el.connectBtn.classList.add("btn-secondary");

      while (pendingQueue.length > 0) {
        const text = pendingQueue.shift();
        ws.send(JSON.stringify({ type: "speak", text }));
      }
    } else if (msg.type === "speaking") {
      el.stopAudioBtn.hidden = !msg.active;
      if (msg.active) setStatus("speaking", "AI กำลังพูด...");
      else if (connected) setStatus("ready", "พร้อมพูด");
    } else if (msg.type === "transcript") {
      appendAiTranscript(msg.text);
    } else if (msg.type === "turn_complete") {
      finalizeAiBubble();
    } else if (msg.type === "reconnecting") {
      setStatus("connecting", "กำลังต่อสายกลับ...");
    } else if (msg.type === "error") {
      setStatus("error", "เกิดข้อผิดพลาด");
      addSystemMessage(`ข้อผิดพลาด: ${msg.message}`);
    }
  };

  ws.onclose = () => {
    connected = false;
    connecting = false;
    el.stopAudioBtn.hidden = true;
    setStatus("disconnected", "ยังไม่เชื่อมต่อ");
    el.connectBtn.textContent = "เชื่อมต่อ AI";
    el.connectBtn.disabled = false;
    el.connectBtn.classList.add("btn-primary");
    el.connectBtn.classList.remove("btn-secondary");
    ws = null;
  };
}

function disconnect() {
  if (ws) {
    try { ws.send(JSON.stringify({ type: "stop" })); } catch {}
    ws.close();
  }
}

function reconnectIfConnected() {
  if (connected || connecting) {
    disconnect();
    setTimeout(connect, 180);
  }
}

function sendSpeech(text, showInChat = true) {
  const clean = text.trim();
  if (!clean) return;
  if (showInChat) addUserMessage(clean);

  if (!connected) {
    pendingQueue.push(clean);
    if (!connecting) connect();
    return;
  }
  ws.send(JSON.stringify({ type: "speak", text: clean }));
}

async function syncAudioLive() {
  savePrefs();
  const payload = getAudioPayload();
  if (ws && connected) {
    ws.send(JSON.stringify({ type: "audio_config", ...payload }));
  } else {
    await fetch("/api/audio/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }
}

// Event Listeners
el.toggleSettingsBtn.addEventListener("click", () => {
  el.settingsDrawer.classList.toggle("collapsed");
});

el.connectBtn.addEventListener("click", () => {
  if (connected || connecting) disconnect();
  else connect();
});

el.modeSelect.addEventListener("change", () => {
  el.personaField.hidden = el.modeSelect.value !== "ai_reply";
  savePrefs();
  reconnectIfConnected();
});

el.voiceSelect.addEventListener("change", () => {
  savePrefs();
  reconnectIfConnected();
});

el.speechSpeed.addEventListener("input", () => {
  el.speechSpeedVal.textContent = `${Number(el.speechSpeed.value).toFixed(2)}×`;
});
el.speechSpeed.addEventListener("change", syncAudioLive);

el.modelSelect.addEventListener("change", () => {
  savePrefs();
  reconnectIfConnected();
});

el.toggleApiKeyBtn.addEventListener("click", () => {
  el.apiKeyInput.type = el.apiKeyInput.type === "password" ? "text" : "password";
});

el.saveApiKeyBtn.addEventListener("click", async () => {
  const key = el.apiKeyInput.value.trim();
  if (!key) {
    el.apiKeyStatusText.textContent = "กรุณากรอก Key ก่อนบันทึก";
    el.apiKeyStatusText.style.color = "var(--warning)";
    return;
  }
  const res = await fetch("/api/apikey", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey: key }),
  });
  const data = await res.json();
  if (data.ok) {
    el.apiKeyInput.value = "";
    el.apiKeyStatusText.textContent = `บันทึกแล้ว (${data.apiKeyMasked})`;
    el.apiKeyStatusText.style.color = "var(--success)";
    if (!connected && !connecting) setStatus("disconnected", "ยังไม่เชื่อมต่อ");
    reconnectIfConnected();
  } else {
    el.apiKeyStatusText.textContent = data.error || "บันทึกไม่สำเร็จ";
    el.apiKeyStatusText.style.color = "var(--danger)";
  }
});

el.micDeviceSelect.addEventListener("change", syncAudioLive);
el.monitorDeviceSelect.addEventListener("change", syncAudioLive);

el.monitorToggle.addEventListener("change", () => {
  el.monitorOptions.hidden = !el.monitorToggle.checked;
  syncAudioLive();
});

el.micGain.addEventListener("input", () => {
  el.micGainVal.textContent = `${Math.round(Number(el.micGain.value) * 100)}%`;
});
el.micGain.addEventListener("change", syncAudioLive);

el.monitorGain.addEventListener("input", () => {
  el.monitorGainVal.textContent = `${Math.round(Number(el.monitorGain.value) * 100)}%`;
});
el.monitorGain.addEventListener("change", syncAudioLive);

el.refreshDevicesBtn.addEventListener("click", async () => {
  const res = await fetch("/api/devices");
  const data = await res.json();
  populateDevices(data.devices, data.suggestedMicDeviceId);
});

el.testAudioBtn.addEventListener("click", async () => {
  el.testAudioStatus.textContent = "กำลังส่งเสียงทดสอบ...";
  const res = await fetch("/api/audio/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(getAudioPayload()),
  });
  const data = await res.json();
  el.testAudioStatus.textContent = data.ok ? "ส่งเสียงทดสอบแล้ว! ดูแถบระดับอินพุตใน Discord ได้เลย" : `ผิดพลาด: ${data.error}`;
});

el.stopAudioBtn.addEventListener("click", async () => {
  if (ws && connected) {
    ws.send(JSON.stringify({ type: "stop_audio" }));
  } else {
    await fetch("/api/audio/stop", { method: "POST" });
  }
});

el.playMediaBtn.addEventListener("click", playMediaLink);
el.stopMediaBtn.addEventListener("click", stopMediaLink);
el.mediaLinkInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    playMediaLink();
  }
});

el.quickPhrases.addEventListener("click", (e) => {
  const btn = e.target.closest(".chip");
  if (!btn) return;
  sendSpeech(btn.dataset.text || "");
});

el.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = el.chatInput.value;
  if (!text.trim()) return;
  el.chatInput.value = "";
  el.chatInput.style.height = "auto";
  sendSpeech(text);
});

el.chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    el.chatForm.requestSubmit();
  }
});

el.chatInput.addEventListener("input", () => {
  el.chatInput.style.height = "auto";
  el.chatInput.style.height = `${Math.min(el.chatInput.scrollHeight, 140)}px`;
});

init();
