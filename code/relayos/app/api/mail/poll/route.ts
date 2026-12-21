import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { pollAll } from "@/lib/mail/service";
import { adminConfigured } from "@/lib/supabase/admin";
import { processPendingAgents } from "@/lib/agents/worker";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Called every minute by the relayos-mail systemd timer (fetches email, then runs the AI agents) on the server itself (127.0.0.1, not through nginx).
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = req.headers.get("x-cron-secret") ?? "";
  // nginx sets X-Real-IP on every proxied request; Next.js itself adds X-Forwarded-For even to local calls, so it cannot be used here.
  const viaProxy = req.headers.has("x-real-ip");
  const ok = secret.length >= 32 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (viaProxy || !ok) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!adminConfigured()) return NextResponse.json({ skipped: "SUPABASE_SERVICE_ROLE_KEY missing" });
  // Mail first, so new emails are queued for the agents in the same run. One failing part never blocks the other.
  const mail = await pollAll().catch((e: Error) => ({ error: e.message }));
  const agents = await processPendingAgents().catch((e: Error) => ({ error: e.message }));
  return NextResponse.json({ mail, agents });
}
