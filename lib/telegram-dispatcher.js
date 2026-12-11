const { TelegramClient, Api } = require("gramjs");
const { StringSession } = require("gramjs/sessions");

const FD_VERIFY_URL = "https://magic-scripts-f.vercel.app/fd";

// ============================================================================
// 8 TELEGRAM USER ACCOUNTS CONFIG (Backend Only — Paste apiId, apiHash, session)
// ============================================================================
const ACCOUNTS_CONFIG = [
  {
    slot: 1,
    label: "Account 1",
    apiId: Number(process.env.TG_API_ID_1 || 0),
    apiHash: process.env.TG_API_HASH_1 || "",
    sessionString: process.env.TG_SESSION_1 || ""
  },
  {
    slot: 2,
    label: "Account 2",
    apiId: Number(process.env.TG_API_ID_2 || 0),
    apiHash: process.env.TG_API_HASH_2 || "",
    sessionString: process.env.TG_SESSION_2 || ""
  },
  {
    slot: 3,
    label: "Account 3",
    apiId: Number(process.env.TG_API_ID_3 || 0),
    apiHash: process.env.TG_API_HASH_3 || "",
    sessionString: process.env.TG_SESSION_3 || ""
  },
  {
    slot: 4,
    label: "Account 4",
    apiId: Number(process.env.TG_API_ID_4 || 0),
    apiHash: process.env.TG_API_HASH_4 || "",
    sessionString: process.env.TG_SESSION_4 || ""
  },
  {
    slot: 5,
    label: "Account 5",
    apiId: Number(process.env.TG_API_ID_5 || 0),
    apiHash: process.env.TG_API_HASH_5 || "",
    sessionString: process.env.TG_SESSION_5 || ""
  },
  {
    slot: 6,
    label: "Account 6",
    apiId: Number(process.env.TG_API_ID_6 || 0),
    apiHash: process.env.TG_API_HASH_6 || "",
    sessionString: process.env.TG_SESSION_6 || ""
  },
  {
    slot: 7,
    label: "Account 7",
    apiId: Number(process.env.TG_API_ID_7 || 0),
    apiHash: process.env.TG_API_HASH_7 || "",
    sessionString: process.env.TG_SESSION_7 || ""
  },
  {
    slot: 8,
    label: "Account 8",
    apiId: Number(process.env.TG_API_ID_8 || 0),
    apiHash: process.env.TG_API_HASH_8 || "",
    sessionString: process.env.TG_SESSION_8 || ""
  }
];

const ALLOWED_MODES_BY_CODE = {
  D: ["text"],
  T: ["text"],
  VM: ["voice", "text"],
  PT: ["pic", "pic_caption", "text"],
  PV: ["pic", "voice"],
  F: ["text", "voice", "pic", "pic_caption"]
};

const clientCache = new Map();

function parseRangeOrInt(input, min = 1, max = 8, fallback = 2) {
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
  if (/^-?\d+$/.test(cleaned)) return Number(cleaned);
  return cleaned.startsWith("@") ? cleaned : `@${cleaned}`;
}

async function verifyIdFromFd(id) {
  const res = await fetch(`${FD_VERIFY_URL}?id=${encodeURIComponent(id)}`);
  if (!res.ok) return "LOCKED";
  const code = (await res.text()).trim().toUpperCase();
  return ALLOWED_MODES_BY_CODE[code] ? code : "LOCKED";
}

async function getConnectedClient(account) {
  if (!account.apiId || !account.apiHash || !account.sessionString) {
    throw new Error(`${account.label} missing apiId, apiHash, or sessionString`);
  }
  if (clientCache.has(account.slot)) {
    const existing = clientCache.get(account.slot);
    if (!existing.connected) await existing.connect();
    return existing;
  }
  const client = new TelegramClient(
    new StringSession(account.sessionString),
    account.apiId,
    account.apiHash,
    { connectionRetries: 3 }
  );
  await client.connect();
  clientCache.set(account.slot, client);
  return client;
}

async function fetchMediaBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Media download failed (${res.status}) for ${url}`);
  const arrBuf = await res.arrayBuffer();
  return Buffer.from(arrBuf);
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
  const senderCount = parseRangeOrInt(sendersRule, 1, ACCOUNTS_CONFIG.length, 4);
  const delayMs = parseDelayToMs(delayRule);
  const normalizedTarget = normalizeTarget(target);
  const startTime = Date.now();
  const tasks = [];

  for (let i = 0; i < senderCount; i++) {
    const acc = ACCOUNTS_CONFIG[i];
    const perAccountCount = parseRangeOrInt(countRule, 1, 8, 2);
    const scheduledEpoch = startTime + i * delayMs;

    for (let j = 0; j < perAccountCount; j++) {
      let msgType = pickRandom(allowedTypes);
      if (msgType === "pic" || msgType === "pic_caption") {
        if (!photoUrls.length) msgType = "text";
      } else if (msgType === "voice") {
        if (!voiceUrls.length) msgType = "text";
      }

      const msgText = pickRandom(messages);
      const mediaUrl =
        msgType === "pic" || msgType === "pic_caption"
          ? pickRandom(photoUrls)
          : msgType === "voice"
          ? pickRandom(voiceUrls)
          : "";

      tasks.push({
        taskId: `t_${startTime}_${acc.slot}_${j + 1}`,
        accountSlot: acc.slot,
        accountLabel: acc.label,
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

async function sendSingleTask(task) {
  const acc = ACCOUNTS_CONFIG.find((a) => a.slot === task.accountSlot);
  if (!acc) throw new Error(`Account slot ${task.accountSlot} not found`);

  const client = await getConnectedClient(acc);
  const entity = await client.getInputEntity(task.target);

  if (task.type === "text") {
    await client.sendMessage(entity, { message: task.text || "Done ✅" });
    return { taskId: task.taskId, slot: acc.slot, type: "text", status: "sent" };
  }

  if (task.type === "pic" || task.type === "pic_caption") {
    const buf = await fetchMediaBuffer(task.mediaUrl);
    buf.name = "feedback.jpg";
    await client.sendFile(entity, {
      file: buf,
      caption: task.type === "pic_caption" ? (task.caption || "") : ""
    });
    return { taskId: task.taskId, slot: acc.slot, type: task.type, status: "sent" };
  }

  if (task.type === "voice") {
    const buf = await fetchMediaBuffer(task.mediaUrl);
    buf.name = "voice.ogg";
    await client.sendFile(entity, {
      file: buf,
      voiceNote: true,
      attributes: [new Api.DocumentAttributeAudio({ voice: true, duration: 3 })]
    });
    return { taskId: task.taskId, slot: acc.slot, type: "voice", status: "sent" };
  }

  throw new Error(`Unsupported task type: ${task.type}`);
}

module.exports = {
  ACCOUNTS_CONFIG,
  ALLOWED_MODES_BY_CODE,
  verifyIdFromFd,
  buildSchedule,
  sendSingleTask
};
