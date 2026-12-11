const crypto = require("crypto");

const FIREBASE_FDS_BASE = "https://reactions-maker-site-default-rtdb.firebaseio.com/fds";
const FIREBASE_FDS_JSON = "https://reactions-maker-site-default-rtdb.firebaseio.com/fds.json";

// Admin Credentials & Secret (update before production)
const ADMIN_USER = process.env.MS_FD_ADMIN_USER || "admin";
const ADMIN_PASS = process.env.MS_FD_ADMIN_PASS || "Ahmad Bhai00";
const ADMIN_SECRET = process.env.MS_FD_ADMIN_SECRET || "ms_feedbacks_admin_secret_key";

async function fbRequest(url, method = "GET", body = null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const opts = {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json"
      },
      signal: controller.signal
    };
    if (body !== null) {
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    if (!res.ok) {
      throw new Error(`Firebase HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function signToken(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + 24 * 60 * 60 * 1000 })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", ADMIN_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expected = crypto.createHmac("sha256", ADMIN_SECRET).update(payload).digest("base64url");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function extractToken(req, body = {}) {
  const auth = String(req.headers?.authorization || "");
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return String(
    req.headers?.["x-admin-token"] ||
    req.query?.token ||
    body?.token ||
    ""
  ).trim();
}

function sanitizeId(rawId) {
  return String(rawId || "")
    .trim()
    .replace(/[.#$/[\]]/g, "_");
}

function normalizeFlags(input = {}) {
  return {
    id: sanitizeId(input.id),
    demo: Boolean(input.demo),
    text_messages: Boolean(input.text_messages ?? input.text),
    voice: Boolean(input.voice),
    pic: Boolean(input.pic),
    updatedAt: new Date().toISOString()
  };
}

function parseJsonBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === "object") {
      return resolve(req.body);
    }
    let raw = "";
    req.on("data", chunk => { raw += chunk; });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Admin-Token");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const body = req.method === "GET" ? {} : await parseJsonBody(req);
  const action = String(req.query?.action || body?.action || "").trim().toLowerCase();

  // 1. Admin Login
  if (req.method === "POST" && (action === "login" || (!action && body?.username && body?.password))) {
    const username = String(body?.username || "").trim();
    const password = String(body?.password || "");

    if (username !== ADMIN_USER || password !== ADMIN_PASS) {
      return res.status(401).json({ ok: false, error: "Invalid admin credentials" });
    }

    const token = signToken(username);
    return res.status(200).json({
      ok: true,
      admin: username,
      token,
      expires_in_hours: 24
    });
  }

  // All other actions require valid Admin Token
  const token = extractToken(req, body);
  const session = verifyToken(token);
  if (!session) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  try {
    // 2. GET -> Fetch all /fds records
    if (req.method === "GET") {
      const data = (await fbRequest(FIREBASE_FDS_JSON, "GET")) || {};
      return res.status(200).json({
        ok: true,
        admin: session.u,
        records: data
      });
    }

    // 3. DELETE or action="delete" -> Delete ID record
    if (req.method === "DELETE" || action === "delete") {
      const targetId = sanitizeId(req.query?.id || body?.id);
      if (!targetId) {
        return res.status(400).json({ ok: false, error: "id is required" });
      }
      await fbRequest(`${FIREBASE_FDS_BASE}/${encodeURIComponent(targetId)}.json`, "DELETE");
      return res.status(200).json({ ok: true, deleted: targetId });
    }

    // 4. POST / PUT -> Create or update ID flags
    if (req.method === "POST" || req.method === "PUT") {
      const record = normalizeFlags(body);
      if (!record.id) {
        return res.status(400).json({ ok: false, error: "id is required" });
      }
      await fbRequest(
        `${FIREBASE_FDS_BASE}/${encodeURIComponent(record.id)}.json`,
        "PUT",
        record
      );
      return res.status(200).json({ ok: true, record });
    }

    return res.status(405).json({ ok: false, error: "Method not allowed" });
  } catch (err) {
    console.error("api/a error:", err);
    return res.status(500).json({ ok: false, error: err.message || "Internal server error" });
  }
};
