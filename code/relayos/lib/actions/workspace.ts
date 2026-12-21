"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { makeSlug } from "@/lib/slug";
import { WS_COOKIE } from "@/lib/workspace";
import { firstError, uuidSchema, workspaceSchema } from "@/lib/validation";
import type { FormState } from "./auth";

const cookieOpts = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 } as const;

export async function createWorkspace(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = workspaceSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_workspace", { p_name: parsed.data.name, p_slug: makeSlug(parsed.data.name) });
  if (error || !data) return { error: error?.message.includes("limit") ? "You have reached the workspace limit." : "Could not create the workspace. Try again." };
  (await cookies()).set(WS_COOKIE, data as string, cookieOpts);
  redirect("/dashboard");
}
export async function switchWorkspace(fd: FormData) {
  const id = uuidSchema.safeParse(fd.get("workspaceId"));
  if (!id.success) return;
  const supabase = await createClient();
  const { data } = await supabase.from("workspace_members").select("workspace_id").eq("workspace_id", id.data).maybeSingle(); // RLS: only own memberships are visible
  if (!data) return;
  (await cookies()).set(WS_COOKIE, id.data, cookieOpts);
  redirect("/dashboard");
}
