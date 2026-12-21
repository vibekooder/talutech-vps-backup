import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { intakeSchema, firstError } from "@/lib/validation";
import { rateLimit } from "@/lib/rate-limit";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: CORS });
export function OPTIONS() { return new NextResponse(null, { status: 204, headers: CORS }); }
export async function POST(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[a-f0-9]{64}$/.test(key)) return json({ error: "Form not found." }, 404);
  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (!rateLimit(`${key}:${ip}`, 5, 60_000)) return json({ error: "Too many requests. Try again in a minute." }, 429);
  const text = await req.text();
  if (text.length > 20_000) return json({ error: "Message too large." }, 413);
  let body: unknown; try { body = JSON.parse(text); } catch { return json({ error: "Invalid request." }, 400); }
  const parsed = intakeSchema.safeParse(body);
  if (!parsed.success) return json({ error: firstError(parsed.error) }, 422);
  if (parsed.data.website) return json({ ok: true }, 201); // honeypot: pretend success, store nothing
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { error } = await supabase.rpc("submit_inquiry", { p_key: key, p_name: parsed.data.name, p_email: parsed.data.email, p_phone: parsed.data.phone ?? null, p_message: parsed.data.message });
  if (error) {
    if (error.code === "P0002") return json({ error: "Form not found." }, 404);
    if (error.code === "P0001") return json({ error: "Too many inquiries. Try again later." }, 429);
    return json({ error: "Could not send your message. Try again." }, 500);
  }
  return json({ ok: true }, 201);
}
