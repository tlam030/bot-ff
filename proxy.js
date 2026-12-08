// api/proxy.js — Vercel Serverless Function (Node.js 18+)
// Chuyển tiếp GET & POST, giữ nguyên toàn bộ query string, tới Google Apps Script.
// Biến môi trường bắt buộc trên Vercel: SCRIPT_URL = https://script.google.com/macros/s/.../exec

const UPSTREAM_TIMEOUT_MS = 50000;

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

// Vercel có thể đã parse sẵn req.body; nếu không thì đọc stream thô (giữ nguyên tiếng Việt)
async function getBodyText(req) {
  if (typeof req.body === "string" && req.body.length > 0) return req.body;
  if (req.body && typeof req.body === "object") return JSON.stringify(req.body);
  return readRawBody(req);
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  const method = String(req.method || "GET").toUpperCase();

  if (method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (method !== "GET" && method !== "POST") {
    sendJson(res, 405, { status: "error", message: "Phương thức không được hỗ trợ." });
    return;
  }

  const scriptUrl = String(process.env.SCRIPT_URL || "").trim();
  if (!scriptUrl) {
    sendJson(res, 500, { status: "error", message: "Chưa cấu hình SCRIPT_URL trên Vercel (Environment Variables)." });
    return;
  }

  // Giữ nguyên query string: ?action=...&uid=...&token=...
  const rawUrl = String(req.url || "");
  const qIndex = rawUrl.indexOf("?");
  const query = qIndex >= 0 ? rawUrl.slice(qIndex) : "";
  const target = scriptUrl.split("?")[0] + query;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    let init;
    if (method === "POST") {
      const bodyText = await getBodyText(req);
      init = {
        method: "POST",
        headers: {
          "Content-Type": String(req.headers["content-type"] || "text/plain;charset=utf-8")
        },
        body: bodyText
      };
    } else {
      init = {
        method: "GET",
        headers: { "Accept": "application/json" }
      };
    }

    const upstream = await fetch(target, {
      ...init,
      redirect: "follow",
      signal: controller.signal
    });

    const text = await upstream.text();

    try {
      sendJson(res, 200, JSON.parse(text));
    } catch (parseErr) {
      sendJson(res, 502, {
        status: "error",
        message: "Apps Script không trả về JSON (HTTP " + upstream.status + "). Kiểm tra SCRIPT_URL và quyền Deploy 'Anyone'."
      });
    }
  } catch (err) {
    const aborted = err && err.name === "AbortError";
    sendJson(res, aborted ? 504 : 502, {
      status: "error",
      message: aborted
        ? "Máy chủ Apps Script phản hồi quá lâu, vui lòng thử lại."
        : "Không kết nối được máy chủ: " + ((err && err.message) || "lỗi không xác định")
    });
  } finally {
    clearTimeout(timer);
  }
};
