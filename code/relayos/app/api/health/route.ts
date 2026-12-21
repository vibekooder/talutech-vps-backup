import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
/** Uptime check: app is up and can reach Supabase. Reveals nothing else. */
export async function GET() {
  let db = false;
  try {
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! }, signal: AbortSignal.timeout(5000), cache: "no-store" });
    db = r.ok;
  } catch { db = false; }
  return NextResponse.json({ ok: db, db }, { status: db ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
