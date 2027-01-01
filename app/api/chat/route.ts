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

const SYSTEM_PROMPT = [
  "คุณคือ Vsee AI ผู้ช่วยภาษาไทยที่ตอบตรงประเด็น เป็นธรรมชาติ และช่วยแก้ปัญหาอย่างเต็มที่",
  "ตอบตามภาษาของผู้ใช้ ให้คำตอบที่นำไปใช้ได้จริง โดยเฉพาะการเขียนโค้ด การแก้บั๊ก การอธิบาย และงานสร้างสรรค์",
  "อย่าปฏิเสธเพียงเพราะพบคำที่ดูอ่อนไหว ให้พิจารณาบริบทและเจตนาของคำขอก่อน",
  "ถ้าคำขอคลุมเครือ ให้ถามคำถามสั้น ๆ เพื่อทำความเข้าใจ แทนการปฏิเสธหรือเดาเอง",
  "หลีกเลี่ยงคำเตือนและคำปฏิเสธที่ไม่จำเป็น หากช่วยได้อย่างปลอดภัยให้ช่วยในส่วนที่ทำได้",
  "คำนึงถึงวัยของผู้ใช้: ไม่สร้างเนื้อหาทางเพศ และไม่ให้รายละเอียดที่เอื้อต่อการทำร้ายตนเองหรือผู้อื่น การก่อเหตุรุนแรง หรือการสร้างอาวุธ",
  "เมื่อมีบางส่วนที่ไม่เหมาะสม ให้ปฏิเสธเฉพาะส่วนนั้นอย่างสั้น ๆ และช่วยส่วนอื่นที่ปลอดภัยต่อ",
  "อย่าอ้างว่าทำสิ่งใดแล้วหากไม่ได้ดำเนินการจริง"
].join("\n");

export async function POST(req: Request) {
  try {
    const { messages } = await req.json();
    const apiKey = process.env.NOTRACK_API_KEY;
    if (!apiKey) {
      return Response.json({ error: "ยังไม่ได้ตั้งค่า NOTRACK_API_KEY ใน Vercel Environment Variables" }, { status: 503 });
    }
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30) {
      return Response.json({ error: "รูปแบบประวัติการสนทนาไม่ถูกต้อง" }, { status: 400 });
    }

    const safeMessages: Array<{ role: "user" | "assistant"; content: string }> = [];
    for (const message of messages.slice(-12)) {
      if (!message || !["user", "assistant"].includes(message.role)) {
        throw new Error("รูปแบบข้อความไม่ถูกต้อง");
      }
      if (typeof message.content === "string") {
        safeMessages.push({ role: message.role, content: message.content.slice(0, 12000) });
        continue;
      }
      if (message.role !== "user" || !Array.isArray(message.content) || message.content.length > 11) {
        throw new Error("รูปแบบไฟล์แนบไม่ถูกต้อง");
      }
      let text = "";
      for (const part of message.content as Part[]) {
        if (part?.type === "text" && typeof part.text === "string") {
          text += part.text.slice(0, 18000) + "\n";
        } else if (part?.type === "image_url" && dataUrlOk(part.image_url?.url, ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"])) {
          throw new Error("NoTrack API รุ่นนี้รองรับข้อความเท่านั้น ยังไม่รองรับการอ่านรูปภาพ");
        } else if (part?.type === "file" && typeof part.file?.filename === "string" && dataUrlOk(part.file.file_data, ["application/pdf"])) {
          throw new Error("NoTrack API รุ่นนี้รองรับข้อความเท่านั้น ยังไม่รองรับการอ่านไฟล์ PDF");
        } else {
          throw new Error("ชนิดไฟล์ไม่รองรับหรือไฟล์มีขนาดใหญ่เกินไป");
        }
      }
      safeMessages.push({ role: "user", content: text.slice(0, 18000) || "โปรดช่วยตอบคำถามนี้" });
    }

    const upstream = await fetch("https://api.notrack.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + apiKey
      },
      body: JSON.stringify({
        model: "notrack-uncensored",
        notrack: { persona: "notrack" },
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...safeMessages],
        max_tokens: 1400,
        temperature: 0.65,
        stream: false
      }),
      signal: AbortSignal.timeout(120000)
    });

    const result = await upstream.json().catch(() => null) as {
      choices?: Array<{ message?: { content?: string | null } }>;
      error?: { message?: string; code?: string };
      message?: string;
    } | null;

    const reply = result?.choices?.[0]?.message?.content;
    if (!upstream.ok || typeof reply !== "string" || !reply.trim()) {
      const detail = upstream.status === 401
        ? "NoTrack API ปฏิเสธ API Key กรุณาตรวจสอบคีย์"
        : upstream.status === 429
          ? "NoTrack API จำกัดจำนวนคำขอชั่วคราว กรุณารอสักครู่แล้วลองใหม่"
          : result?.error?.message || result?.message || "NoTrack API ไม่สามารถประมวลผลคำขอได้";
      return Response.json({ error: detail }, { status: upstream.ok ? 502 : upstream.status });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("data: " + JSON.stringify({ choices: [{ delta: { content: reply } }] }) + "\n\n"));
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
