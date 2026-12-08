// api/shorten.js — Vercel Serverless Function
// Relay gọi API tạo link rút gọn thay cho Google Apps Script (IP Vercel thường không bị chặn như IP Google).
// Biến môi trường bắt buộc trên Vercel: SHORTEN_SECRET (chuỗi bí mật, ≥ 24 ký tự)
//
// Chỉ chuyển tiếp tới đúng các endpoint đã liệt kê dưới đây (host + đường dẫn). Không phải open proxy.

const ALLOWED_ENDPOINTS = [
  // Lấy Key (chuỗi 3 link)
  { host: "link4m.co", path: "/api-shorten/v2" },
  { host: "manager.gtraffic.io", path: "/api/cong-khai/tao-lien-ket" },
  { host: "manager.trafficso1.com", path: "/api/cong-khai/tao-lien-ket" },
  // Nạp game topup (giữ nguyên)
  { host: "link4m.co", path: "/st" },
  { host: "gtraffic.io", path: "/st" },
  { host: "trafficso1.com", path: "/st" },
  { host: "2ktraffic.com", path: "/api/quicklink/st" },
  { host: "azlink.io", path: "/st" }
];

const UPSTREAM_TIMEOUT_MS = 15000;

const BROWSER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Referer": "https://bufflikeff.site/"
};

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function isAllowed(target) {
  return ALLOWED_ENDPOINTS.some(e => e.host === target.hostname && e.path === target.pathname);
}

module.exports = async function handler(req, res) {
  if (String(req.method || "GET").toUpperCase() !== "GET") {
    return sendJson(res, 405, { error: "Method not allowed" });
  }

  const params = new URL(req.url || "/", "https://bufflikeff.site").searchParams;

  // Chặn người lạ dùng relay: thiếu secret hoặc chưa cấu hình thì từ chối
  const secret = process.env.SHORTEN_SECRET || "";
  if (!secret || params.get("s") !== secret) {
    return sendJson(res, 401, { error: "Unauthorized" });
  }

  let target;
  try {
    target = new URL(params.get("u") || "");
  } catch (e) {
    return sendJson(res, 400, { error: "URL không hợp lệ" });
  }

  if (target.protocol !== "https:" || !isAllowed(target)) {
    return sendJson(res, 403, { error: "Endpoint không được phép" });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    // redirect: "manual" để lấy được Location nếu dịch vụ trả link qua chuyển hướng
    const upstream = await fetch(target.toString(), {
      method: "GET",
      headers: BROWSER_HEADERS,
      redirect: "manual",
      signal: controller.signal
    });

    const body = await upstream.text();
    return sendJson(res, 200, {
      httpStatus: upstream.status,
      location: upstream.headers.get("location") || "",
      body: body.slice(0, 2000)
    });
  } catch (err) {
    const aborted = err && err.name === "AbortError";
    return sendJson(res, 200, {
      httpStatus: 0,
      location: "",
      body: "",
      error: aborted ? "Dịch vụ rút gọn phản hồi quá lâu" : ((err && err.message) || "fetch failed")
    });
  } finally {
    clearTimeout(timer);
  }
};
