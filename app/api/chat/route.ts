export const runtime = "nodejs";

type Part =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "file"; file: { filename: string; file_data: string } };

function dataUrlOk(value: unknown, allowed: string[]) {
  if (typeof value !== "string" || value.length > 4_200_000) return false;
  const match = value.match(/^data:([^;,]+);base64,[A-Za-z0-9+/=]+$/);
  return !!match && allowed.includes(match[1]);
}

export async function POST(req: Request) {
  try {
    const { messages } = await req.json();
    const workerUrl = process.env.VSEE_AI_WORKER_URL;
    const backendKey = process.env.VSEE_BACKEND_KEY;
    if (!workerUrl || !backendKey) {
      return Response.json({ error: "ยังไม่ได้ตั้งค่า Vsee AI Worker ใน Environment Variables" }, { status: 503 });
    }
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30) {
      return Response.json({ error: "รูปแบบประวัติการสนทนาไม่ถูกต้อง" }, { status: 400 });
    }

    const safeMessages: Array<{ role: "user" | "assistant"; content: string; attachments?: Array<{ name: string; data: string }> }> = [];
    for (let index = 0; index < messages.slice(-12).length; index++) {
      const message = messages.slice(-12)[index];
      if (!message || !["user", "assistant"].includes(message.role)) throw new Error("รูปแบบข้อความไม่ถูกต้อง");
      if (typeof message.content === "string") {
        safeMessages.push({ role: message.role, content: message.content.slice(0, 12000) });
        continue;
      }
      if (message.role !== "user" || !Array.isArray(message.content) || message.content.length > 11) {
        throw new Error("รูปแบบไฟล์แนบไม่ถูกต้อง");
      }
      let text = "";
      const attachments: Array<{ name: string; data: string }> = [];
      for (const part of message.content as Part[]) {
        if (part?.type === "text" && typeof part.text === "string") {
          text += part.text.slice(0, 18000) + "\n";
        } else if (part?.type === "image_url" && dataUrlOk(part.image_url?.url, ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"])) {
          attachments.push({ name: "image-" + (attachments.length + 1) + ".img", data: part.image_url.url });
        } else if (part?.type === "file" && typeof part.file?.filename === "string" && dataUrlOk(part.file.file_data, ["application/pdf"])) {
          attachments.push({ name: part.file.filename.slice(0, 160), data: part.file.file_data });
        } else {
          throw new Error("ชนิดไฟล์ไม่รองรับหรือไฟล์มีขนาดใหญ่เกินไป");
        }
      }
      safeMessages.push({ role: "user", content: text.slice(0, 18000) || "โปรดช่วยตรวจสอบไฟล์ที่แนบมา", ...(attachments.length ? { attachments } : {}) });
    }

    const upstream = await fetch(workerUrl.replace(/\/$/, ""), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + backendKey },
      body: JSON.stringify({ messages: safeMessages }),
      signal: AbortSignal.timeout(120000)
    });
    const result = await upstream.json().catch(() => null) as { reply?: string; error?: { message?: string; code?: string } } | null;
    if (!upstream.ok || !result?.reply) {
      const detail = result?.error?.message || "Vsee AI Worker ไม่สามารถประมวลผลคำขอได้";
      return Response.json({ error: detail }, { status: upstream.ok ? 502 : upstream.status });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("data: " + JSON.stringify({ choices: [{ delta: { content: result.reply } }] }) + "\n\n"));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    });
    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" }
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ" }, { status: 400 });
  }
}
