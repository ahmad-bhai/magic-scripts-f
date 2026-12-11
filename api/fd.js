const FIREBASE_FDS_URL = "https://reactions-maker-site-default-rtdb.firebaseio.com/fds.json";
const FIREBASE_USERS_URL = "https://reactions-maker-site-default-rtdb.firebaseio.com/users.json";

async function safeFetch(url) {
  const fetchFn = typeof globalThis.fetch === "function"
    ? globalThis.fetch.bind(globalThis)
    : (await import("node-fetch")).default;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetchFn(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal
    });
    if (!res.ok) return null;
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function findRecordById(dataObj, targetId) {
  if (!dataObj || typeof dataObj !== "object") return null;

  // Direct key match
  if (Object.prototype.hasOwnProperty.call(dataObj, targetId) && dataObj[targetId]) {
    return dataObj[targetId];
  }

  // Nested / field match (record.id === targetId)
  for (const key of Object.keys(dataObj)) {
    const item = dataObj[key];
    if (item && typeof item === "object" && String(item.id || "").trim() === targetId) {
      return item;
    }
  }
  return null;
}

function evaluateFlags(cfg) {
  const demo = Boolean(cfg.demo);
  const text = Boolean(cfg.text_messages ?? cfg.text);
  const voice = Boolean(cfg.voice);
  const pic = Boolean(cfg.pic);

  // All 4 options ON
  if (demo && text && voice && pic) return "F";

  // Single-flag & combo rules
  if (demo && !text && !voice && !pic) return "D";
  if (!demo && text && !voice && !pic) return "T";
  if (!demo && text && voice && !pic) return "VM";
  if (!demo && text && pic && !voice) return "PT";
  if (!demo && voice && pic && !text) return "PV";

  // Extra combinations support if admin enables multiple flags
  if (demo && text && !voice && !pic) return "DT";
  if (!demo && text && voice && pic) return "VPT";

  return "LOCKED";
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  try {
    const host = req.headers?.host || "localhost";
    const parsedUrl = new URL(req.url || "/", `https://${host}`);
    const incomingId = String(parsedUrl.searchParams.get("id") || req.query?.id || "").trim();
    const format = String(parsedUrl.searchParams.get("format") || req.query?.format || "text").toLowerCase();

    if (!incomingId) {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      return res.status(200).send("ERR");
    }

    const allFds = await safeFetch(FIREBASE_FDS_URL);
    const fdRecord = findRecordById(allFds, incomingId);

    let code = "LOCKED";
    let source = "none";
    let flags = { demo: false, text_messages: false, voice: false, pic: false };

    if (fdRecord && typeof fdRecord === "object") {
      source = "fds";
      flags = {
        demo: Boolean(fdRecord.demo),
        text_messages: Boolean(fdRecord.text_messages ?? fdRecord.text),
        voice: Boolean(fdRecord.voice),
        pic: Boolean(fdRecord.pic)
      };
      code = evaluateFlags(flags);
    } else {
      // Fallback to /users if ID not found in /fds
      const allUsers = await safeFetch(FIREBASE_USERS_URL);
      const userRecord = findRecordById(allUsers, incomingId);
      if (userRecord && String(userRecord.status || "").toLowerCase() === "active") {
        source = "users";
        code = "F";
        flags = { demo: true, text_messages: true, voice: true, pic: true };
      }
    }

    if (format === "json") {
      return res.status(200).json({
        id: incomingId,
        code,
        source,
        flags
      });
    }

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(200).send(code);
  } catch (err) {
    console.error("fd handler error:", err);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    return res.status(200).send("ERR");
  }
}
