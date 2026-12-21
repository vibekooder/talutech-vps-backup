"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { makeSlug } from "@/lib/slug";
import { WS_COOKIE } from "@/lib/workspace";
import { rateLimit } from "@/lib/rate-limit";
import { DEFAULT_SETTINGS } from "@/lib/booking/slots";
import { AI_INSTRUCTIONS, DEMO_NAME, KNOWLEDGE } from "@/lib/demo/data";
import { buildDemo } from "@/lib/demo/build";
import type { FormState } from "./auth";

const cookieOpts = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 } as const;

/** Creates a new workspace owned by the caller and fills it with fictional sample data. Nothing is sent to anyone. */
export async function createDemoWorkspace(_: FormState, _fd: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!adminConfigured()) return { error: "The demo is not available on this server." };
  if (!rateLimit(`demo:${user.id}`, 3, 60 * 60_000)) return { error: "Too many demo workspaces this hour. Try again later." };

  const { data: ws, error } = await supabase.rpc("create_workspace", { p_name: DEMO_NAME, p_slug: makeSlug(DEMO_NAME) });
  if (error || !ws) return { error: error?.message.includes("limit") ? "You have reached the workspace limit." : "Could not create the workspace. Try again." };
  const wsId = ws as string;

  try {
    // Owner-level settings go through the caller's own session (RLS applies)
    const own = await Promise.all([
      supabase.from("booking_settings").insert({ workspace_id: wsId, ...DEFAULT_SETTINGS, public_enabled: true }),
      supabase.from("workspaces").update({ ai_instructions: AI_INSTRUCTIONS }).eq("id", wsId),
      supabase.from("knowledge_sources").insert(KNOWLEDGE.map((k) => ({ workspace_id: wsId, ...k }))),
    ]);
    const ownErr = own.find((r) => r.error)?.error; if (ownErr) throw ownErr;

    // Sample customers' inbound messages can only be written by the server, as real incoming mail would be
    const db = createAdminClient(); const d = buildDemo(wsId, user.id);
    for (const [table, rows] of [["customers", d.customers], ["leads", d.leads], ["conversations", d.conversations], ["messages", d.messages], ["tasks", d.tasks], ["appointments", d.appointments]] as const) {
      const { error: e } = await db.from(table).insert(rows as Record<string, unknown>[]); if (e) throw new Error(`${table}: ${e.message}`);
    }
    for (const c of d.conversationAi) { const { error: e } = await db.from("conversations").update(c.patch).eq("id", c.id).eq("workspace_id", wsId); if (e) throw new Error(`conversations: ${e.message}`); }
  } catch (e) {
    console.error("demo workspace:", e instanceof Error ? e.message : e);
    await supabase.rpc("delete_workspace", { ws: wsId, confirm_name: DEMO_NAME }); // don't leave a half-filled workspace behind
    return { error: "Could not fill the demo workspace. Try again." };
  }
  (await cookies()).set(WS_COOKIE, wsId, cookieOpts);
  redirect("/dashboard");
}
