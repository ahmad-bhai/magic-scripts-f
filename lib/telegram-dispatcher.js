const FD_VERIFY_URL = "https://magic-scripts-f.vercel.app/fd";

// ============================================================================
// 4 BOT SLOTS (PC RAM SLOTS STYLE: Slot 1 .. Slot 4)
// Har slot mein apna bot token aayega. Jo slot khali hoga wo automatically skip hoga.
// Env support: TG_BOT_TOKEN_1, TG_BOT_TOKEN_2, TG_BOT_TOKEN_3, TG_BOT_TOKEN_4
// ya TG_BOT_TOKENS="tok1,tok2,tok3,tok4"
// ============================================================================
const BOT_SLOTS_CONFIG = [
  {
    slot: 1,
    slotName: "SLOT_1",
    label: "Slot 1",
    token: (process.env.TG_BOT_TOKEN_1 || "9143107827:AAH_mi6ND25DGAE2Msmvm1LbeP68VIZQSeA").trim()
  },
  {
    slot: 2,
    slotName: "SLOT_2",
    label: "Slot 2",
    token: (process.env.TG_BOT_TOKEN_2 || "9069360781:AAH0nPrVYLOHw1xb6gbTIa6CmVj0d4AEVEM").trim()
  },
  {
    slot: 3,
    slotName: "SLOT_3",
    label: "Slot 3",
    token: (process.env.TG_BOT_TOKEN_3 || "9180665699:AAECdpSPeJ-hEUtkB76tYogNzA5Z6QnShHA").trim()
  },
  {
    slot: 4,
    slotName: "SLOT_4",
    label: "Slot 4",
    token: (process.env.TG_BOT_TOKEN_4 || "9182448144:AAHV3ZkUfD8tiU7kcFFp6R-LV1d0QUNIbwc").trim()
  }
];

function loadBotSlots() {
  const fromList = String(process.env.TG_BOT_TOKENS || "")
    .split(/[\n,]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  return BOT_SLOTS_CONFIG
    .map((s, idx) => ({
      slot: s.slot,
      slotName: s.slotName,
      label: s.label,
      token: s.token || fromList[idx] || ""
    }))
    .filter((s) => Boolean(s.token));
}

const BOTS_CONFIG = loadBotSlots();

const ALLOWED_MODES_BY_CODE = {
  D: ["text"],
  T: ["text"],
  VM: ["voice", "text"],
  PT: ["pic", "pic_caption", "text"],
  PV: ["pic", "voice"],
  F: ["text", "voice", "pic", "pic_caption"]
};

function parseRangeOrInt(input, min = 1, max = 4, fallback = 2) {
  const str = String(input ?? "").trim();
  if (str.includes("-")) {
    const parts = str.split("-").map((x) => parseInt(x.trim(), 10));
    if (!Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
      const lo = Math.max(min, Math.min(max, Math.min(parts[0], parts[1])));
      const hi = Math.max(min, Math.min(max, Math.max(parts[0], parts[1])));
      return Math.floor(Math.random() * (hi - lo + 1)) + lo;
    }
  }
  const num = parseInt(str, 10);
  return !Number.isNaN(num) ? Math.max(min, Math.min(max, num)) : fallback;
}

function parseDelayToMs(input) {
  const str = String(input || "1s").trim().toLowerCase();
  const m = str.match(/^(\d+(?:\.\d+)?)\s*(ms|s|sec|m|min|h)?$/);
  if (!m) return 1000;
  const val = parseFloat(m[1]);
  const unit = m[2] || "s";
  if (unit === "ms") return Math.max(100, Math.round(val));
  if (unit === "m" || unit === "min") return Math.max(100, Math.round(val * 60 * 1000));
  if (unit === "h") return Math.max(100, Math.round(val * 3600 * 1000));
  return Math.max(100, Math.round(val * 1000));
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function normalizeTarget(rawTarget) {
  const cleaned = String(rawTarget || "").trim();
  if (!cleaned) return "";
  if (/^-?\d+$/.test(cleaned)) return cleaned;
  return cleaned.startsWith("@") ? cleaned : `@${cleaned}`;
}

async function verifyIdFromFd(id) {
  try {
    const res = await fetch(`${FD_VERIFY_URL}?id=${encodeURIComponent(id)}`);
    if (!res.ok) return "LOCKED";
    const code = (await res.text()).trim().toUpperCase();
    return ALLOWED_MODES_BY_CODE[code] ? code : "LOCKED";
  } catch (_) {
    return "LOCKED";
  }
}

async function fetchMediaBlob(url, mimeType) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Media download failed (${res.status}) for ${url}`);
  }
  const arrBuf = await res.arrayBuffer();
  return new Blob([arrBuf], { type: mimeType });
}

function buildSchedule({
  target,
  messages,
  photoUrls = [],
  voiceUrls = [],
  countRule,
  delayRule,
  sendersRule,
  allowedTypes
}) {
  const activeSlots = BOTS_CONFIG;
  const maxSlots = Math.max(1, Math.min(4, activeSlots.length));
  const senderCount = parseRangeOrInt(sendersRule, 1, maxSlots, Math.min(4, maxSlots));
  const delayMs = parseDelayToMs(delayRule);
  const normalizedTarget = normalizeTarget(target);
  const startTime = Date.now();
  const tasks = [];

  const safeMessages = Array.isArray(messages) && messages.length ? messages : ["Done ✅"];
  const safePhotos = Array.isArray(photoUrls) ? photoUrls : [];
  const safeVoices = Array.isArray(voiceUrls) ? voiceUrls : [];
  const safeModes = Array.isArray(allowedTypes) && allowedTypes.length ? allowedTypes : ["text"];

  for (let i = 0; i < senderCount; i++) {
    const botSlot = activeSlots[i % activeSlots.length];
    const perSlotCount = parseRangeOrInt(countRule, 1, 8, 2);
    const scheduledEpoch = startTime + i * delayMs;

    for (let j = 0; j < perSlotCount; j++) {
      let msgType = pickRandom(safeModes);
      if (msgType === "pic" || msgType === "pic_caption") {
        if (!safePhotos.length) msgType = "text";
      } else if (msgType === "voice") {
        if (!safeVoices.length) msgType = "text";
      }

      const msgText = pickRandom(safeMessages);
      const mediaUrl =
        msgType === "pic" || msgType === "pic_caption"
          ? pickRandom(safePhotos)
          : msgType === "voice"
          ? pickRandom(safeVoices)
          : "";

      tasks.push({
        taskId: `t_${startTime}_${botSlot.slot}_${j + 1}`,
        accountSlot: botSlot.slot,
        slotName: botSlot.slotName,
        accountLabel: botSlot.label,
        target: normalizedTarget,
        type: msgType,
        text: msgType === "text" ? msgText : "",
        caption: msgType === "pic_caption" ? msgText : "",
        mediaUrl,
        delayMs: i * delayMs,
        scheduledAt: new Date(scheduledEpoch).toISOString()
      });
    }
  }

  return { senderCount, delayMs, normalizedTarget, tasks };
}

async function callBotApi(token, method, payloadOrForm) {
  const url = `https://api.telegram.org/bot${token}/${method}`;
  const isForm = typeof FormData !== "undefined" && payloadOrForm instanceof FormData;
  const res = await fetch(url, {
    method: "POST",
    headers: isForm ? undefined : { "Content-Type": "application/json" },
    body: isForm ? payloadOrForm : JSON.stringify(payloadOrForm)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json.description || `Telegram Bot API error (${res.status})`);
  }
  return json.result;
}

async function sendSingleTask(task) {
  const botSlot = BOTS_CONFIG.find((b) => b.slot === task.accountSlot) || BOTS_CONFIG[0];
  if (!botSlot || !botSlot.token) {
    throw new Error("No active Bot Slot configured (fill Slot 1..4 via TG_BOT_TOKEN_1..4 or TG_BOT_TOKENS)");
  }

  if (task.type === "text") {
    await callBotApi(botSlot.token, "sendMessage", {
      chat_id: task.target,
      text: task.text || "Done ✅"
    });
    return { taskId: task.taskId, slot: botSlot.slot, slotName: botSlot.slotName, type: "text", status: "sent" };
  }

  if (task.type === "pic" || task.type === "pic_caption") {
    if (!task.mediaUrl) {
      throw new Error("Photo URL missing for pic/pic_caption task");
    }
    const blob = await fetchMediaBlob(task.mediaUrl, "image/jpeg");
    const form = new FormData();
    form.append("chat_id", String(task.target));
    form.append("photo", blob, "feedback.jpg");
    if (task.type === "pic_caption" && task.caption) {
      form.append("caption", task.caption);
    }
    await callBotApi(botSlot.token, "sendPhoto", form);
    return { taskId: task.taskId, slot: botSlot.slot, slotName: botSlot.slotName, type: task.type, status: "sent" };
  }

  if (task.type === "voice") {
    if (!task.mediaUrl) {
      throw new Error("Voice URL missing for voice task");
    }
    const blob = await fetchMediaBlob(task.mediaUrl, "audio/ogg");
    const form = new FormData();
    form.append("chat_id", String(task.target));
    form.append("voice", blob, "voice.ogg");
    await callBotApi(botSlot.token, "sendVoice", form);
    return { taskId: task.taskId, slot: botSlot.slot, slotName: botSlot.slotName, type: "voice", status: "sent" };
  }

  throw new Error(`Unsupported task type: ${task.type}`);
}

module.exports = {
  BOT_SLOTS_CONFIG,
  BOTS_CONFIG,
  ALLOWED_MODES_BY_CODE,
  verifyIdFromFd,
  buildSchedule,
  sendSingleTask
};
