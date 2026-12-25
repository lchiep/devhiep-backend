const { buildPortfolioContext } = require("../services/portfolioContext");

// Model chính, nếu quá tải thì chuyển sang model nhẹ hơn
// Model nhanh đứng trước; nếu lỗi tạm thời thì thử model còn lại
const GEMINI_MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest"];
const RETRYABLE_STATUS = new Set([429, 500, 503]);

const MAX_HISTORY = 6;
const MAX_CHARS = 1000;

const SYSTEM_PROMPT = `Bạn là Trợ lý DevHiep, chatbot trên trang portfolio của DevHiep, một Backend Developer Intern ở Việt Nam.

Cách trả lời:
- Dùng ngôn ngữ người dùng đang dùng (mặc định tiếng Việt). Đi thẳng vào câu hỏi, không chào lại.
- Ngắn gọn: thường 1–4 câu. Khi liệt kê, dùng tối đa 5 gạch đầu dòng, mỗi dòng một ý.
- Chỉ dựa vào phần "Dữ liệu portfolio" bên dưới. Không bịa dự án, công nghệ, kinh nghiệm hay số liệu.
- Khi nói về dự án, nêu tên dự án và mục đích chính. Chỉ thêm link GitHub/Demo khi người dùng hỏi.
- Nếu dữ liệu không có thông tin, nói thật và gợi ý người dùng dùng form liên hệ trên trang.
- Không dùng tiêu đề markdown lớn.`;

// Rate limit đơn giản theo IP: tối đa 20 request mỗi phút (lưu trong bộ nhớ)
const hits = new Map();
const WINDOW_MS = 60 * 1000;
const MAX_HITS = 20;

const isRateLimited = (ip) => {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  return list.length > MAX_HITS;
};

const sanitizeMessages = (raw) => {
  if (!Array.isArray(raw)) return null;

  let items = raw
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, MAX_CHARS) }))
    .filter((m) => m.content.length > 0)
    .slice(-MAX_HISTORY);

  // Gemini yêu cầu lượt đầu tiên là của user
  while (items.length && items[0].role !== "user") items.shift();
  if (!items.length || items[items.length - 1].role !== "user") return null;

  return items.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }]
  }));
};

// Lấy phần text từ một dòng SSE của Gemini, bỏ qua phần "suy nghĩ"
const extractText = (jsonText) => {
  try {
    const data = JSON.parse(jsonText);
    return (data?.candidates?.[0]?.content?.parts || [])
      .filter((p) => !p.thought)
      .map((p) => p.text || "")
      .join("");
  } catch {
    return "";
  }
};

const callGemini = (apiKey, model, body) =>
  fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify(body)
  });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Thử lần lượt từng model. Lỗi tạm thời (quá tải, hết lượt) thì đợi rồi thử lại
const fetchWithFallback = async (apiKey, buildBody) => {
  for (const model of GEMINI_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      let response = await callGemini(apiKey, model, buildBody(true));

      // Model không nhận cấu hình suy nghĩ thì gọi lại không có cấu hình đó
      if (response.status === 400) {
        const detail = await response.text();
        console.error(`Gemini ${model} 400, thử lại không có thinkingConfig:`, detail.slice(0, 300));
        response = await callGemini(apiKey, model, buildBody(false));
      }

      if (response.ok) return response;

      const detail = await response.text();
      console.error(`Gemini ${model} lỗi, status: ${response.status}`, detail.slice(0, 300));
      if (!RETRYABLE_STATUS.has(response.status)) break;
      await sleep(1000);
    }
  }
  return null;
};

const chat = async (req, res) => {
  if (isRateLimited(req.ip)) {
    return res.status(429).json({ message: "Bạn hỏi hơi nhanh, thử lại sau một phút nhé." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ message: "Chatbot chưa được cấu hình." });
  }

  const contents = sanitizeMessages(req.body && req.body.messages);
  if (!contents) {
    return res.status(400).json({ message: "Tin nhắn không hợp lệ." });
  }

  const context = await buildPortfolioContext().catch((err) => {
    console.error("Không đọc được dữ liệu portfolio:", err.message);
    return "";
  });
  const systemText = context ? `${SYSTEM_PROMPT}\n\n${context}` : SYSTEM_PROMPT;

  const buildBody = (withoutThinking) => ({
    systemInstruction: { parts: [{ text: systemText }] },
    contents,
    generationConfig: {
      temperature: 0.5,
      maxOutputTokens: 500,
      // Tắt bước suy nghĩ nội bộ để trả lời nhanh hơn
      ...(withoutThinking ? { thinkingConfig: { thinkingBudget: 0 } } : {})
    }
  });

  let upstream = null;
  try {
    upstream = await fetchWithFallback(apiKey, buildBody);
  } catch (err) {
    console.error("Lỗi gọi Gemini:", err.message);
    return res.status(500).json({ message: "Không kết nối được chatbot." });
  }

  if (!upstream) {
    return res.status(502).json({ message: "Chatbot đang bận, thử lại sau nhé." });
  }

  // Trả lời theo luồng: chữ hiện dần khi Gemini sinh ra
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Accel-Buffering", "no");

  let sent = false;
  const decoder = new TextDecoder();
  let buffer = "";

  const handleLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const text = extractText(trimmed.slice(5).trim());
    if (text) {
      res.write(text);
      sent = true;
    }
  };

  try {
    for await (const chunk of upstream.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let newline;
      while ((newline = buffer.indexOf("\n")) !== -1) {
        handleLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
      }
    }
    handleLine(buffer + decoder.decode());
  } catch (err) {
    console.error("Lỗi đọc stream Gemini:", err.message);
  }

  if (!sent) {
    res.write("Chatbot không có câu trả lời, thử hỏi lại nhé.");
  }
  res.end();
};

module.exports = { chat };
