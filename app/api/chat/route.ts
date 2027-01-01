export const runtime = "nodejs";

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } } | { type: "file"; file: { filename: string; file_data: string } };
type ChatMessage = { role: "user" | "assistant"; content: string | Part[] };

function validDataUrl(value: unknown, allowed: string[]) {
  if (typeof value !== "string" || value.length > 7_500_000) return false;
  const match = value.match(/^data:([^;,]+);base64,[A-Za-z0-9+/=]+$/);
  return !!match && allowed.includes(match[1]);
}

export async function POST(req: Request) {
  try {
    const { messages } = await req.json();
    const token = process.env.NEON_AI_GATEWAY_TOKEN;
    const base = process.env.NEON_AI_GATEWAY_BASE_URL;
    if (!token || !base) return Response.json({ error: "ยังไม่ได้ตั้งค่า Neon AI Gateway ใน Environment Variables" }, { status: 503 });
    if (!Array.isArray(messages) || messages.length === 0) return Response.json({ error: "ไม่พบข้อความสำหรับส่งให้ AI" }, { status: 400 });

    const safe: ChatMessage[] = messages.slice(-12).map((message: any) => {
      if (!message || !["user", "assistant"].includes(message.role)) throw new Error("รูปแบบข้อความไม่ถูกต้อง");
      if (typeof message.content === "string") return { role: message.role, content: message.content.slice(0, 12000) };
      if (message.role !== "user" || !Array.isArray(message.content) || message.content.length > 11) throw new Error("รูปแบบไฟล์แนบไม่ถูกต้อง");
      const parts: Part[] = [];
      for (const part of message.content) {
        if (part?.type === "text" && typeof part.text === "string") parts.push({ type: "text", text: part.text.slice(0, 18000) });
        else if (part?.type === "image_url" && validDataUrl(part.image_url?.url, ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"])) parts.push({ type: "image_url", image_url: { url: part.image_url.url } });
        else if (part?.type === "file" && typeof part.file?.filename === "string" && validDataUrl(part.file.file_data, ["application/pdf"])) parts.push({ type: "file", file: { filename: part.file.filename.slice(0, 160), file_data: part.file.file_data } });
        else throw new Error("ชนิดไฟล์ไม่รองรับหรือไฟล์มีขนาดใหญ่เกินไป");
      }
      return { role: "user", content: parts };
    });

    const system = "You are Vsee AI, a thoughtful and helpful assistant. Reply in the user's language. Understand the user's goal before acting; when requirements are unclear, ask only the most useful clarifying questions before writing code. Do not reject a request based on keywords alone; assess its actual intent and context. Be honest about limitations. Never expose secrets or claim an action was completed unless it really was. Keep responses age-appropriate and do not facilitate harm, credential theft, account impersonation, or bypassing security.";
    const upstream = await fetch(`${base.replace(/\/$/, "")}/v1/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.NEON_AI_MODEL || "gemini-3-8-flash", messages: [{ role: "system", content: system }, ...safe], max_tokens: 1800, stream: true })
    });
    if (!upstream.ok) {
      const detail = (await upstream.text()).slice(0, 1200);
      return Response.json({ error: `Neon AI Gateway ตอบกลับ ${upstream.status}: ${detail}` }, { status: upstream.status });
    }
    if (!upstream.body) return Response.json({ error: "ไม่พบข้อมูลตอบกลับจาก AI" }, { status: 502 });
    return new Response(upstream.body, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ" }, { status: 400 });
  }
}