// api/proxy.js - Vercel Serverless Function đọc biến môi trường SCRIPT_URL
export default async function handler(req, res) {
  const scriptUrl = process.env.SCRIPT_URL;

  if (!scriptUrl) {
    return res.status(500).json({
      status: "error",
      message: "Chưa cấu hình biến môi trường SCRIPT_URL trên Vercel!"
    });
  }

  try {
    // Chuyển tiếp query string (nếu gọi GET)
    const url = new URL(scriptUrl);
    if (req.query) {
      Object.entries(req.query).forEach(([key, val]) => {
        if (val !== undefined) url.searchParams.set(key, String(val));
      });
    }

    const fetchOptions = {
      method: req.method,
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      }
    };

    if (req.method !== "GET" && req.method !== "HEAD" && req.body) {
      fetchOptions.body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
    }

    const upstream = await fetch(url.toString(), fetchOptions);
    const text = await upstream.text();

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.status(upstream.status).send(text);
  } catch (error) {
    return res.status(502).json({
      status: "error",
      message: "Lỗi kết nối máy chủ Google Apps Script từ Vercel Proxy."
    });
  }
}
