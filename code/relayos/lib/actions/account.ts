"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { getAppContext, WS_COOKIE } from "@/lib/workspace";
import { changePasswordSchema, firstError, profileSchema } from "@/lib/validation";

export type AccountState = { error?: string; ok?: string } | undefined;

export async function updateProfile(_: AccountState, fd: FormData): Promise<AccountState> {
  const parsed = profileSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.from("profiles").update({ full_name: parsed.data.fullName }).eq("id", user.id);
  if (error) return { error: "Could not save your name." };
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

export async function changePassword(_: AccountState, fd: FormData): Promise<AccountState> {
  const parsed = changePasswordSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: error.message.includes("different") ? "Choose a password you have not used here before." : "Could not change the password. Sign out and in again, then retry." };
  return { ok: "Password changed." };
}

export async function deleteWorkspace(_: AccountState, fd: FormData): Promise<AccountState> {
  const { supabase, current } = await getAppContext();
  if (current.role !== "owner") return { error: "Only owners can delete a workspace." };
  const { error } = await supabase.rpc("delete_workspace", { ws: current.id, confirm_name: String(fd.get("confirm") ?? "") });
  if (error) return { error: error.code === "P0006" ? `Type the workspace name exactly: ${current.name}` : "Could not delete the workspace." };
  (await cookies()).delete(WS_COOKIE);
  redirect("/dashboard");
}

export async function deleteAccount(_: AccountState, fd: FormData): Promise<AccountState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (String(fd.get("confirm") ?? "").trim().toLowerCase() !== "delete") return { error: "Type DELETE to confirm." };
  if (!adminConfigured()) return { error: "Account deletion is not configured on this server. Contact support." };
  const { data: blockers } = await supabase.rpc("account_deletion_blockers");
  const list = (blockers as { name: string }[] | null) ?? [];
  if (list.length) return { error: `Make someone else an owner first in: ${list.map((b) => b.name).join(", ")}.` };
  const { error } = await supabase.rpc("prepare_account_deletion");
  if (error) return { error: "Could not delete your workspaces. Try again." };
  const { error: delErr } = await createAdminClient().auth.admin.deleteUser(user.id);
  if (delErr) return { error: "Your workspaces were deleted, but the account could not be removed. Contact support." };
  await supabase.auth.signOut();
  (await cookies()).delete(WS_COOKIE);
  redirect("/login?notice=account-deleted");
}
