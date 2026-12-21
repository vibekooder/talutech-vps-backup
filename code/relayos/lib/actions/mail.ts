"use server";
import { revalidatePath } from "next/cache";
import { getAppContext } from "@/lib/workspace";
import { rateLimit } from "@/lib/rate-limit";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { encryptSecret, encryptionConfigured } from "@/lib/mail/crypto";
import { checkMailHost } from "@/lib/mail/host-check";
import { replySubject } from "@/lib/mail/format";
import { pollAccount, sendReply, testConnection, type MailAccountRow } from "@/lib/mail/service";
import { decryptSecret } from "@/lib/mail/crypto";
import { emailReplySchema, firstError, mailAccountSchema } from "@/lib/validation";

export type MailState = { error?: string; ok?: string; warning?: string } | undefined;
const NOT_READY = "Email is not set up on this server yet (SUPABASE_SERVICE_ROLE_KEY or MAIL_ENCRYPTION_KEY is missing).";

async function adminCtx() {
  const ctx = await getAppContext();
  if (!["owner", "admin"].includes(ctx.current.role)) throw new Error("Only owners and admins can manage the mailbox.");
  if (!adminConfigured() || !encryptionConfigured()) throw new Error(NOT_READY);
  return ctx;
}

export async function saveMailAccount(_: MailState, fd: FormData): Promise<MailState> {
  try {
    const { current, user } = await adminCtx();
    if (!rateLimit(`mailcfg:${current.id}`, 8, 10 * 60_000)) return { error: "Too many attempts. Wait a few minutes and try again." };
    const parsed = mailAccountSchema.safeParse(Object.fromEntries(fd));
    if (!parsed.success) return { error: firstError(parsed.error) };
    const d = parsed.data;
    const db = createAdminClient();
    const { data: existing } = await db.from("mail_accounts").select("password_enc").eq("workspace_id", current.id).maybeSingle();
    const prevEnc = (existing as { password_enc: string } | null)?.password_enc;
    const password = d.password || (prevEnc ? decryptSecret(prevEnc) : "");
    if (!password) return { error: "Enter the mailbox password." };
    for (const h of [d.imapHost, d.smtpHost]) { const bad = await checkMailHost(h); if (bad) return { error: bad }; }
    const pos = await testConnection({ ...d, password });
    const { error } = await db.from("mail_accounts").upsert({
      workspace_id: current.id, email_address: d.emailAddress, display_name: d.displayName ?? null, imap_host: d.imapHost, imap_port: d.imapPort,
      smtp_host: d.smtpHost, smtp_port: d.smtpPort, username: d.username, password_enc: encryptSecret(password), enabled: true,
      uid_validity: pos.uidValidity, last_uid: pos.lastUid, last_checked_at: new Date().toISOString(), last_error: null, created_by: user.id,
    } as never);
    if (error) { console.error("mail_accounts upsert failed:", error.message); return { error: `Connected, but could not save the settings (${error.message}). Run the latest file in supabase/migrations in the Supabase SQL Editor.` }; }
    await db.from("activity_logs").insert({ workspace_id: current.id, actor_id: user.id, action: "mailbox.connected", entity_type: "workspace", entity_id: current.id, metadata: { email: d.emailAddress } } as never);
    revalidatePath("/settings");
    if (pos.smtpWarning) return { ok: `Connected ${d.emailAddress} for receiving: new emails will appear in the inbox within a minute.`, warning: pos.smtpWarning };
    return { ok: `Connected ${d.emailAddress}. New emails will appear in the inbox within a minute.` };
  } catch (e) { return { error: (e as Error).message }; }
}

export async function disconnectMailAccount(): Promise<void> {
  const { current, user } = await adminCtx();
  const db = createAdminClient();
  await db.from("mail_accounts").delete().eq("workspace_id", current.id);
  await db.from("activity_logs").insert({ workspace_id: current.id, actor_id: user.id, action: "mailbox.disconnected", entity_type: "workspace", entity_id: current.id, metadata: {} } as never);
  revalidatePath("/settings");
}

export async function checkMailNow(_: MailState): Promise<MailState> {
  try {
    const { current } = await getAppContext();
    if (current.role === "viewer") return { error: "Viewers cannot do this." };
    if (!adminConfigured() || !encryptionConfigured()) return { error: NOT_READY };
    if (!rateLimit(`mailcheck:${current.id}`, 6, 60_000)) return { error: "Checked a moment ago. Try again in a minute." };
    const db = createAdminClient();
    const { data } = await db.from("mail_accounts").select("*").eq("workspace_id", current.id).maybeSingle();
    if (!data) return { error: "No mailbox is connected. Connect one in Settings." };
    const r = await pollAccount(db, data as MailAccountRow);
    revalidatePath("/inbox"); revalidatePath("/settings");
    return { ok: r.imported ? `${r.imported} new email${r.imported === 1 ? "" : "s"}.` : "No new email." };
  } catch (e) { return { error: (e as Error).message }; }
}

/** Emails the reply to the conversation's customer (only to them: this is not a general-purpose mail sender) and saves it to the thread. */
export async function sendEmailReply(fd: FormData): Promise<{ error?: string }> {
  try {
    const { supabase, current, user } = await getAppContext();
    if (current.role === "viewer") return { error: "Viewers cannot send email." };
    const d = emailReplySchema.safeParse(Object.fromEntries(fd));
    if (!d.success) return { error: firstError(d.error) };
    if (!adminConfigured() || !encryptionConfigured()) return { error: NOT_READY };
    if (!rateLimit(`mailsend:${current.id}`, 60, 60 * 60_000)) return { error: "Hourly sending limit reached for this workspace. Try again later." };
    // Read through the user's own client: RLS proves the conversation belongs to a workspace they are in.
    const { data: conv } = await supabase.from("conversations").select("id,subject,customer_id").eq("id", d.data.conversationId).eq("workspace_id", current.id).maybeSingle();
    if (!conv) return { error: "Conversation not found." };
    const { data: cust } = conv.customer_id ? await supabase.from("customers").select("email").eq("id", conv.customer_id).maybeSingle() : { data: null };
    if (!cust?.email) return { error: "This customer has no email address. Add one to the contact first." };
    const { data: msgs } = await supabase.from("messages").select("kind,email_message_id,created_at").eq("conversation_id", conv.id).not("email_message_id", "is", null).order("created_at");
    const ids = (msgs ?? []).map((m) => m.email_message_id as string);
    const lastInbound = [...(msgs ?? [])].reverse().find((m) => m.kind === "inbound")?.email_message_id ?? undefined;
    const db = createAdminClient();
    const { data: acc } = await db.from("mail_accounts").select("*").eq("workspace_id", current.id).eq("enabled", true).maybeSingle();
    if (!acc) return { error: "No mailbox is connected. An admin can connect one in Settings." };
    const a = acc as MailAccountRow;
    const messageId = await sendReply(a, { to: cust.email, subject: replySubject(conv.subject), text: d.data.body, fromName: a.display_name || current.name,
      inReplyTo: lastInbound ?? undefined, references: ids.slice(-20) });
    const { error } = await supabase.from("messages").insert({ workspace_id: current.id, conversation_id: conv.id, kind: "outbound", body: d.data.body, author_id: user.id, email_message_id: messageId, email_from: a.email_address });
    await supabase.from("conversations").update({ ai_draft: null, ai_draft_meta: null, ai_draft_at: null }).eq("id", conv.id).eq("workspace_id", current.id);
    revalidatePath(`/inbox/${conv.id}`); revalidatePath("/inbox");
    if (error) return { error: "The email was sent, but saving it to the conversation failed. Refresh the page." };
    return {};
  } catch (e) { return { error: (e as Error).message }; }
}
