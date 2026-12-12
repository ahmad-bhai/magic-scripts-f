const {
  BOTS_CONFIG,
  ALLOWED_MODES_BY_CODE,
  verifyIdFromFd,
  buildSchedule,
  sendSingleTask
} = require("../lib/telegram-dispatcher");

function readBody(req) {
  return new Promise((resolve) => {
    if (req && req.body && typeof req.body === "object") {
      resolve(req.body);
      return;
    }
    let data = "";
    if (!req || typeof req.on !== "function") {
      resolve({});
      return;
    }
    req.on("data", (chunk) => {
      data += chunk;
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (_) {
        resolve({});
      }
    });
    req.on("error", () => {
      resolve({});
    });
  });
}

function parseList(val) {
  if (Array.isArray(val)) {
    return val.map((x) => String(x || "").trim()).filter(Boolean);
  }
  return String(val || "")
    .split(/[\n,]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method === "GET") {
    const id = String((req.query && req.query.id) || "").trim();
    if (!id) {
      return res.status(400).json({ ok: false, error: "id parameter required" });
    }
    try {
      const code = await verifyIdFromFd(id);
      return res.status(200).json({
        ok: true,
        id,
        code,
        allowedTypes: ALLOWED_MODES_BY_CODE[code] || [],
        totalBotsConfigured: BOTS_CONFIG.length
      });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: (err && err.message) || "Verification failed"
      });
    }
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    const body = await readBody(req);
    const id = String(body.id || "").trim();
    const target = String(body.target || body.targetUsername || "").trim();
    const messages = parseList(body.messages);
    const photoUrls = parseList(body.photoUrls);
    const voiceUrls = parseList(body.voiceUrls);

    if (!id) {
      return res.status(400).json({ ok: false, error: "Access ID required" });
    }
    if (!target) {
      return res.status(400).json({ ok: false, error: "Target username or ID required" });
    }
    if (!messages.length) {
      return res.status(400).json({ ok: false, error: "At least one message required" });
    }

    const code = await verifyIdFromFd(id);
    const allowedTypes = ALLOWED_MODES_BY_CODE[code];
    if (!allowedTypes) {
      return res.status(403).json({ ok: false, code: "LOCKED", error: "ID is locked or invalid" });
    }

    const { senderCount, delayMs, normalizedTarget, tasks } = buildSchedule({
      target,
      messages,
      photoUrls,
      voiceUrls,
      countRule: body.countRule ?? "1-3",
      delayRule: body.delayRule ?? "1s",
      sendersRule: body.sendersRule ?? "1-4",
      allowedTypes
    });

    const executeNow = Boolean(body.executeNow);
    const results = [];

    if (executeNow) {
      for (const task of tasks) {
        if (task.delayMs > 0 && task.delayMs <= 6000) {
          await new Promise((r) => setTimeout(r, Math.min(task.delayMs, 1500)));
        }
        try {
          const sent = await sendSingleTask(task);
          results.push(sent);
        } catch (err) {
          results.push({
            taskId: task.taskId,
            slot: task.accountSlot,
            status: "error",
            error: (err && err.message) || "Send error"
          });
        }
      }
    }

    return res.status(200).json({
      ok: true,
      id,
      code,
      allowedTypes,
      target: normalizedTarget,
      senderCount,
      delayMs,
      totalTasks: tasks.length,
      tasks,
      results
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: (err && err.message) || "Server error"
    });
  }
};
