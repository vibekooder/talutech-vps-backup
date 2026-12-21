import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
export const WS_COOKIE = "relayos_ws";
export type Workspace = { id: string; name: string; slug: string; plan: string; role: string };
/** Resolves user + workspaces from the database (RLS-scoped). The cookie is only a hint and is validated against real membership. */
export async function getAppContext() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("workspace_members").select("role, workspaces(id,name,slug,plan)").eq("user_id", user.id).order("created_at");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const workspaces: Workspace[] = (data ?? []).flatMap((m: any) => (m.workspaces ? [{ ...m.workspaces, role: m.role }] : []));
  if (workspaces.length === 0) redirect("/onboarding");
  const wanted = (await cookies()).get(WS_COOKIE)?.value;
  const current = workspaces.find((w) => w.id === wanted) ?? workspaces[0];
  return { supabase, user, workspaces, current };
}

export type Member = { id: string; role: string; name: string; email: string };
export async function getMembers(supabase: Awaited<ReturnType<typeof createClient>>, workspaceId: string): Promise<Member[]> {
  const { data } = await supabase.from("workspace_members").select("user_id, role").eq("workspace_id", workspaceId).order("created_at");
  const ids = (data ?? []).map((m) => m.user_id);
  const { data: profs } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  return (data ?? []).map((m) => { const p = (profs ?? []).find((x) => x.id === m.user_id); return { id: m.user_id, role: m.role, name: p?.full_name || p?.email || "Member", email: p?.email ?? "" }; });
}
