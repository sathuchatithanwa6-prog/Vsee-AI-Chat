export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    const { messages, model } = await req.json();
    const key = process.env.AI_GATEWAY_API_KEY;
    if (!key) return Response.json({ error: "ยังไม่ได้ตั้งค่า AI_GATEWAY_API_KEY ใน Environment Variables" }, { status: 503 });
    if (!Array.isArray(messages) || messages.length === 0) return Response.json({ error: "ไม่พบข้อความสำหรับส่งให้ AI" }, { status: 400 });
    const safe = messages.slice(-24).map((m: any) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
    const upstream = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: model || process.env.AI_MODEL || "openai/gpt-4.1-mini", messages: [{ role: "system", content: "You are Vsee AI, a thoughtful and helpful assistant. Understand the user's goal and ask concise clarifying questions when requirements are unclear. Be honest about limitations and never expose secrets." }, ...safe], stream: true })
    });
    if (!upstream.ok) {
      const detail = (await upstream.text()).slice(0, 1200);
      return Response.json({ error: `AI Gateway ตอบกลับ ${upstream.status}: ${detail}` }, { status: upstream.status });
    }
    return new Response(upstream.body, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ" }, { status: 500 });
  }
}