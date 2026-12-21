"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAppContext, WS_COOKIE } from "@/lib/workspace";
import { createClient } from "@/lib/supabase/server";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { encryptionConfigured } from "@/lib/mail/crypto";
import { sendPlain, type MailAccountRow } from "@/lib/mail/service";
import { rateLimit } from "@/lib/rate-limit";
import { brand } from "@/lib/brand";
import { getT } from "@/lib/i18n/server";
import { seatLimit } from "@/lib/plans";
import { billingEnabled } from "@/lib/billing/stripe";
import { firstError, inviteSchema, memberRoleSchema, must, uuidSchema } from "@/lib/validation";

export type InviteState = { error?: string; ok?: string; link?: string; warning?: string } | undefined;
const inviteLink = (token: string) => `${brand.siteUrl}/invite/${token}`;
const ROLE_TEXT: Record<string, string> = { admin: "an admin", member: "a team member", viewer: "a viewer" };

/** Tries to email the invitation from the workspace mailbox. Returns a warning when it could not, never throws. */
async function emailInvite(workspaceId: string, workspaceName: string, inviter: string, to: string, role: string, link: string): Promise<string | undefined> {
  if (!adminConfigured() || !encryptionConfigured()) return "No email was sent: share the link yourself.";
  try {
    const { data: acc } = await createAdminClient().from("mail_accounts").select("*").eq("workspace_id", workspaceId).eq("enabled", true).maybeSingle();
    if (!acc) return "No mailbox is connected, so no email was sent: share the link yourself.";
    const t = await getT(); const v = { inviter, ws: workspaceName, brand: brand.name, role: t(ROLE_TEXT[role] ?? role), link, to };
    await sendPlain(acc as MailAccountRow, { to, fromName: workspaceName, subject: t("{inviter} invited you to {ws} on {brand}", v),
      text: t("Hi,\n\n{inviter} invited you to join {ws} on {brand} as {role}.\n\nAccept the invitation here (valid for 7 days):\n{link}\n\nSign in or create an account with this email address ({to}).\n", v) });
    return undefined;
  } catch (e) { return `The email could not be sent (${(e as Error).message}) Share the link yourself.`; }
}

export async function inviteMember(_: InviteState, fd: FormData): Promise<InviteState> {
  const { supabase, current, user } = await getAppContext();
  if (!["owner", "admin"].includes(current.role)) return { error: "Only owners and admins can invite people." };
  if (!rateLimit(`invite:${current.id}`, 20, 60 * 60_000)) return { error: "Too many invitations this hour. Try again later." };
  const parsed = inviteSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { email, role } = parsed.data;
  if (role === "admin" && current.role !== "owner") return { error: "Only owners can invite admins." };
  const { data: members } = await supabase.from("workspace_members").select("user_id").eq("workspace_id", current.id);
  const ids = (members ?? []).map((m) => m.user_id);
  if (billingEnabled()) {
    const { count: open } = await supabase.from("invitations").select("id", { count: "exact", head: true }).eq("workspace_id", current.id).is("accepted_at", null).neq("email", email).gt("expires_at", new Date().toISOString());
    if (ids.length + (open ?? 0) >= seatLimit(current.plan)) return { error: `Your plan allows ${seatLimit(current.plan)} users. Upgrade in Billing to invite more.` };
  }
  const { data: existing } = ids.length ? await supabase.from("profiles").select("id").in("id", ids).eq("email", email).limit(1) : { data: [] };
  if (existing?.length) return { error: `${email} is already in this workspace.` };
  // A new invitation replaces an older open one for the same address (fresh link, fresh 7 days)
  await supabase.from("invitations").delete().eq("workspace_id", current.id).eq("email", email).is("accepted_at", null);
  const { data: inv, error } = await supabase.from("invitations").insert({ workspace_id: current.id, email, role, invited_by: user.id }).select("token").single();
  if (error || !inv) return { error: "Could not create the invitation. You may not have permission." };
  await supabase.from("activity_logs").insert({ workspace_id: current.id, actor_id: user.id, action: "member.invited", entity_type: "workspace", entity_id: current.id, metadata: { email, role } });
  const { data: me } = await supabase.from("profiles").select("full_name,email").eq("id", user.id).maybeSingle();
  const link = inviteLink(inv.token);
  const warning = await emailInvite(current.id, current.name, me?.full_name || me?.email || "A colleague", email, role, link);
  revalidatePath("/settings");
  return { ok: warning ? `Invitation for ${email} created.` : `Invitation emailed to ${email}.`, link, warning };
}

export async function revokeInvitation(fd: FormData) {
  const { supabase, current } = await getAppContext();
  const id = must(uuidSchema, fd.get("id"));
  const { error } = await supabase.from("invitations").delete().eq("id", id).eq("workspace_id", current.id);
  if (error) throw new Error("Could not cancel the invitation.");
  revalidatePath("/settings");
}

export async function changeMemberRole(fd: FormData) {
  const { supabase, current } = await getAppContext();
  if (current.role !== "owner") throw new Error("Only owners can change roles.");
  const d = must(memberRoleSchema, Object.fromEntries(fd));
  const { error } = await supabase.from("workspace_members").update({ role: d.role }).eq("workspace_id", current.id).eq("user_id", d.userId);
  if (error) throw new Error(error.message.includes("owner") ? "A workspace must keep at least one owner." : "Could not change the role.");
  revalidatePath("/settings"); revalidatePath("/", "layout");
}

export async function removeMember(fd: FormData) {
  const { supabase, current, user } = await getAppContext();
  const userId = must(uuidSchema, fd.get("userId"));
  if (userId === user.id) throw new Error("Use “Leave workspace” to remove yourself.");
  if (current.role !== "owner") throw new Error("Only owners can remove people.");
  const { error } = await supabase.from("workspace_members").delete().eq("workspace_id", current.id).eq("user_id", userId);
  if (error) throw new Error(error.message.includes("owner") ? "A workspace must keep at least one owner." : "Could not remove the member.");
  revalidatePath("/settings");
}

export async function leaveWorkspace() {
  const { supabase, current, user } = await getAppContext();
  const { error } = await supabase.from("workspace_members").delete().eq("workspace_id", current.id).eq("user_id", user.id);
  if (error) throw new Error(error.message.includes("owner") ? "You are the only owner. Make someone else an owner first." : "Could not leave the workspace.");
  (await cookies()).delete(WS_COOKIE);
  redirect("/dashboard");
}

const ACCEPT_ERRORS: Record<string, string> = {
  P0002: "This invitation does not exist. Ask for a new link.", P0003: "This invitation was already used.",
  P0004: "This invitation has expired. Ask for a new one.", P0005: "This invitation was sent to a different email address. Sign in with that address.",
};
export async function acceptInvitation(_: InviteState, fd: FormData): Promise<InviteState> {
  const token = uuidSchema.safeParse(fd.get("token"));
  if (!token.success) return { error: ACCEPT_ERRORS.P0002 };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/invite/${token.data}`)}`);
  const { data: ws, error } = await supabase.rpc("accept_invitation", { p_token: token.data });
  if (error || !ws) return { error: ACCEPT_ERRORS[error?.code ?? ""] ?? "Could not accept the invitation. Try again." };
  (await cookies()).set(WS_COOKIE, ws as string, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  redirect("/dashboard");
}
