const express = require("express");
const fetch = require("node-fetch");

const app = express();

const FIREBASE_FDS_ROOT = "https://reactions-maker-site-default-rtdb.firebaseio.com/fds";

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

async function fetchFdRecord(id) {
  const safeId = encodeURIComponent(String(id || "").trim());
  if (!safeId) return null;

  const res = await fetch(`${FIREBASE_FDS_ROOT}/${safeId}.json`, {
    method: "GET",
    headers: { Accept: "application/json" }
  });
  if (!res.ok) return null;
  return await res.json();
}

function resolveAccessCode(cfg) {
  if (!cfg || typeof cfg !== "object") return "LOCKED";

  const demo = Boolean(cfg.demo);
  const text = Boolean(cfg.text_messages ?? cfg.text);
  const voice = Boolean(cfg.voice);
  const pic = Boolean(cfg.pic);

  // All options ON
  if (demo && text && voice && pic) return "F";

  // Demo only (all others false)
  if (demo && !text && !voice && !pic) return "D";

  // Text only (all others false)
  if (!demo && text && !voice && !pic) return "T";

  // Voice + Text (others false)
  if (!demo && text && voice && !pic) return "VM";

  // Pic + Text (others false)
  if (!demo && text && pic && !voice) return "PT";

  // Pic + Voice (others false)
  if (!demo && voice && pic && !text) return "PV";

  // Fallback for other combinations if needed
  return "LOCKED";
}

async function handleFdRequest(req, res) {
  const id = String(req.query.id || "").trim();
  res.setHeader("Content-Type", "text/plain; charset=utf-8");

  if (!id) {
    return res.status(400).send("ERR");
  }

  try {
    const record = await fetchFdRecord(id);
    if (!record) {
      return res.status(404).send("LOCKED");
    }

    const code = resolveAccessCode(record);
    return res.status(200).send(code);
  } catch (err) {
    console.error("MS Feedbacks /fd error:", err);
    return res.status(500).send("ERR");
  }
}

// Supports /fd?id={id} and /api/fd?id={id}
app.get("/fd", handleFdRequest);
app.get("/api/fd", handleFdRequest);
app.get("/", handleFdRequest);

module.exports = app;
