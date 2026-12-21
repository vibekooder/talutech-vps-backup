import "server-only";
import { randomUUID } from "node:crypto";
import { ImapFlow } from "imapflow";
import { simpleParser, type ParsedMail } from "mailparser";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret } from "./crypto";
import { bracket, cleanSubject, clampBody, isAutomated, stripQuoted, threadIds } from "./format";

export type MailConfig = { emailAddress: string; displayName?: string | null; imapHost: string; imapPort: number; smtpHost: string; smtpPort: number; username: string; password: string };
export type MailAccountRow = {
  workspace_id: string; email_address: string; display_name: string | null; imap_host: string; imap_port: number; smtp_host: string; smtp_port: number;
  username: string; password_enc: string; enabled: boolean; uid_validity: number | null; last_uid: number | null;
};
export const rowToConfig = (r: MailAccountRow): MailConfig => ({
  emailAddress: r.email_address, displayName: r.display_name, imapHost: r.imap_host, imapPort: r.imap_port, smtpHost: r.smtp_host, smtpPort: r.smtp_port,
  username: r.username, password: decryptSecret(r.password_enc),
});

const TIMEOUT = 20_000;
const imapClient = (c: MailConfig) => new ImapFlow({
  host: c.imapHost, port: c.imapPort, secure: c.imapPort === 993, auth: { user: c.username, pass: c.password },
  logger: false, connectionTimeout: TIMEOUT, greetingTimeout: TIMEOUT, socketTimeout: 60_000, emitLogs: false,
});
const smtpTransport = (c: MailConfig) => nodemailer.createTransport({
  host: c.smtpHost, port: c.smtpPort, secure: c.smtpPort === 465, requireTLS: c.smtpPort === 587, auth: { user: c.username, pass: c.password },
  connectionTimeout: TIMEOUT, greetingTimeout: TIMEOUT, socketTimeout: 30_000,
});

const NETWORK_CODES = ["ETIMEDOUT", "ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH", "ESOCKET", "ECONNECTION"];
/** True when the server could not be reached at all (as opposed to a rejected login). */
export const isNetworkError = (e: unknown) => NETWORK_CODES.includes((e as { code?: string })?.code ?? "");

/** Human-readable error without credentials. */
export function mailError(e: unknown, where: "IMAP" | "SMTP"): string {
  const err = e as { authenticationFailed?: boolean; responseCode?: number; code?: string; message?: string; responseText?: string };
  if (err?.authenticationFailed || err?.responseCode === 535 || err?.code === "EAUTH") return `${where}: the server rejected the username or password. Some providers need an app password.`;
  if (where === "SMTP" && isNetworkError(e))
    return `Sending is blocked: this server cannot reach the outgoing mail server (${err.code}). Many hosting providers block outgoing email ports 465 and 587 until you ask their support to open them.`;
  if (isNetworkError(e) || err?.code === "ENOTFOUND") return `${where}: could not connect to the server (${err.code}). Check the server name and port.`;
  return `${where}: ${(err?.responseText || err?.message || "unknown error").slice(0, 300)}`;
}

/** Logs in to both servers. Returns the inbox position so only mail arriving after connecting is imported.
 *  If only the outgoing server is unreachable (blocked network, not a wrong password), receiving still works: smtpWarning explains it. */
export async function testConnection(c: MailConfig): Promise<{ uidValidity: number; lastUid: number; smtpWarning?: string }> {
  const imap = imapClient(c);
  let pos: { uidValidity: number; lastUid: number };
  try {
    await imap.connect();
    const box = await imap.mailboxOpen("INBOX", { readOnly: true });
    pos = { uidValidity: Number(box.uidValidity), lastUid: Math.max(0, Number(box.uidNext) - 1) };
  } catch (e) { throw new Error(mailError(e, "IMAP")); } finally { await imap.logout().catch(() => imap.close()); }
  try { await smtpTransport(c).verify(); } catch (e) {
    if (isNetworkError(e)) return { ...pos, smtpWarning: mailError(e, "SMTP") };
    throw new Error(mailError(e, "SMTP"));
  }
  return pos;
}

type Admin = ReturnType<typeof createAdminClient>;
const headerText = (m: ParsedMail, name: string) => { const v = m.headers.get(name); return v == null ? undefined : typeof v === "string" ? v : JSON.stringify(v); };
const htmlToText = (html: string) => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Stores one inbound email. Returns "imported" or the reason it was skipped. */
export async function importMessage(db: Admin, acc: MailAccountRow, parsed: ParsedMail, fallbackId: string): Promise<string> {
  const ws = acc.workspace_id;
  const sender = parsed.from?.value?.[0];
  const fromAddr = (sender?.address ?? "").toLowerCase().trim();
  if (!fromAddr || fromAddr.length > 254) return "no sender";
  if (fromAddr === acc.email_address) return "own message";
  if (isAutomated({ from: fromAddr, autoSubmitted: headerText(parsed, "auto-submitted"), precedence: headerText(parsed, "precedence"),
    listId: headerText(parsed, "list-id"), listUnsubscribe: headerText(parsed, "list-unsubscribe"), xAutoResponseSuppress: headerText(parsed, "x-auto-response-suppress") })) return "automated";

  const messageId = (parsed.messageId ?? fallbackId).replace(/^<|>$/g, "").slice(0, 900);
  const { data: dup } = await db.from("messages").select("id").eq("workspace_id", ws).eq("email_message_id", messageId).maybeSingle();
  if (dup) return "duplicate";

  const body = clampBody(stripQuoted(parsed.text ?? (parsed.html ? htmlToText(parsed.html) : "")));
  const refs = threadIds(parsed.inReplyTo, parsed.references);
  let conversationId: string | null = null;
  if (refs.length) {
    const { data } = await db.from("messages").select("conversation_id").eq("workspace_id", ws).in("email_message_id", refs).limit(1);
    conversationId = (data?.[0] as { conversation_id: string } | undefined)?.conversation_id ?? null;
  }
  if (!conversationId) {
    const name = (sender?.name?.trim() || fromAddr).slice(0, 120);
    let { data: cust } = await db.from("customers").select("id").eq("workspace_id", ws).eq("email", fromAddr).maybeSingle();
    if (!cust) ({ data: cust } = await db.from("customers").insert({ workspace_id: ws, name, email: fromAddr, created_by: null } as never).select("id").single());
    const customerId = (cust as { id: string } | null)?.id ?? null;
    const { data: lead } = await db.from("leads").insert({ workspace_id: ws, customer_id: customerId, title: `Email from ${name}`.slice(0, 200), source: "email", created_by: null } as never).select("id").single();
    const { data: conv, error } = await db.from("conversations").insert({ workspace_id: ws, customer_id: customerId, lead_id: (lead as { id: string } | null)?.id ?? null,
      subject: cleanSubject(parsed.subject), channel: "email" } as never).select("id").single();
    if (error || !conv) throw new Error(`could not create conversation: ${error?.message}`);
    conversationId = (conv as { id: string }).id;
    await db.from("activity_logs").insert({ workspace_id: ws, actor_id: null, action: "email.received", entity_type: "conversation", entity_id: conversationId, metadata: { from: fromAddr } } as never);
  }
  const { error } = await db.from("messages").insert({ workspace_id: ws, conversation_id: conversationId, kind: "inbound", body, email_message_id: messageId, email_from: fromAddr,
    created_at: (parsed.date && !isNaN(+parsed.date) && +parsed.date < Date.now() + 60_000 ? parsed.date : new Date()).toISOString() } as never);
  if (error && !/duplicate/i.test(error.message)) throw new Error(`could not save message: ${error.message}`);
  return "imported";
}

const MAX_PER_RUN = 25;
/** Fetches new mail for one workspace. Only messages newer than the stored position are read; nothing is deleted or marked on the server. */
export async function pollAccount(db: Admin, acc: MailAccountRow): Promise<{ imported: number; skipped: number }> {
  const c = rowToConfig(acc);
  const imap = imapClient(c);
  let imported = 0, skipped = 0;
  try {
    await imap.connect();
    const box = await imap.mailboxOpen("INBOX", { readOnly: true });
    const uidValidity = Number(box.uidValidity); const newest = Math.max(0, Number(box.uidNext) - 1);
    if (acc.uid_validity !== uidValidity || acc.last_uid == null) {
      // Mailbox was reset or never read: start from now instead of importing old mail.
      await db.from("mail_accounts").update({ uid_validity: uidValidity, last_uid: newest, last_checked_at: new Date().toISOString(), last_error: null } as never).eq("workspace_id", acc.workspace_id);
      return { imported, skipped };
    }
    let last = Number(acc.last_uid);
    if (newest > last) {
      const uids: number[] = [];
      for await (const m of imap.fetch(`${last + 1}:*`, { uid: true }, { uid: true })) if (m.uid > last) uids.push(m.uid);
      for (const uid of uids.sort((a, b) => a - b).slice(0, MAX_PER_RUN)) {
        const msg = await imap.fetchOne(String(uid), { source: true, size: true }, { uid: true });
        if (msg && msg.source && (msg.size ?? 0) <= 15 * 1024 * 1024) {
          const parsed = await simpleParser(msg.source, { skipImageLinks: true, skipTextToHtml: true });
          const r = await importMessage(db, acc, parsed, `relayos-${uidValidity}-${uid}@${c.imapHost}`);
          if (r === "imported") imported++; else skipped++;
        } else skipped++;
        last = uid;
        await db.from("mail_accounts").update({ last_uid: last } as never).eq("workspace_id", acc.workspace_id);
      }
    }
    await db.from("mail_accounts").update({ last_checked_at: new Date().toISOString(), last_error: null } as never).eq("workspace_id", acc.workspace_id);
  } catch (e) {
    const msg = e instanceof Error && e.message.startsWith("could not") ? e.message : mailError(e, "IMAP");
    await db.from("mail_accounts").update({ last_checked_at: new Date().toISOString(), last_error: msg.slice(0, 500) } as never).eq("workspace_id", acc.workspace_id);
    throw new Error(msg);
  } finally { await imap.logout().catch(() => imap.close()); }
  return { imported, skipped };
}

let running: Promise<unknown> | null = null;
/** Polls every enabled mailbox, one at a time. Overlapping calls share the same run. */
export function pollAll(): Promise<{ accounts: number; imported: number; errors: number }> {
  running ??= (async () => {
    const db = createAdminClient();
    const { data, error } = await db.from("mail_accounts").select("*").eq("enabled", true);
    if (error) throw new Error(`could not read mailboxes: ${error.message}`);
    let imported = 0, errors = 0;
    for (const acc of (data ?? []) as MailAccountRow[]) {
      try { imported += (await pollAccount(db, acc)).imported; } catch { errors++; }
    }
    return { accounts: data?.length ?? 0, imported, errors };
  })().finally(() => { running = null; });
  return running as Promise<{ accounts: number; imported: number; errors: number }>;
}

/** Sends a reply in the customer's thread and keeps a copy in the mailbox's Sent folder (best effort). Returns the new Message-ID. */
export async function sendReply(acc: MailAccountRow, opts: { to: string; subject: string; text: string; fromName: string; inReplyTo?: string; references: string[] }): Promise<string> {
  const c = rowToConfig(acc);
  const domain = c.emailAddress.split("@")[1] ?? "relayos.local";
  const messageId = `${randomUUID()}@${domain}`;
  const raw = await new MailComposer({
    from: { name: opts.fromName, address: c.emailAddress }, to: opts.to, subject: opts.subject, text: opts.text, messageId: bracket(messageId), date: new Date(),
    inReplyTo: opts.inReplyTo ? bracket(opts.inReplyTo) : undefined, references: opts.references.length ? opts.references.map(bracket).join(" ") : undefined,
  }).compile().build();
  try { await smtpTransport(c).sendMail({ envelope: { from: c.emailAddress, to: [opts.to] }, raw }); } catch (e) { throw new Error(mailError(e, "SMTP")); }
  const imap = imapClient(c);
  try {
    await imap.connect();
    const sent = (await imap.list()).find((b) => b.specialUse === "\\Sent");
    if (sent) await imap.append(sent.path, raw, ["\\Seen"]);
  } catch { /* the email was sent; a missing Sent copy is not an error */ } finally { await imap.logout().catch(() => imap.close()); }
  return messageId;
}

/** Sends a plain new email (not a reply) from the connected mailbox. Used for team invitations. */
export async function sendPlain(acc: MailAccountRow, opts: { to: string; subject: string; text: string; fromName: string }): Promise<void> {
  const c = rowToConfig(acc);
  try {
    await smtpTransport(c).sendMail({ from: { name: opts.fromName, address: c.emailAddress }, to: opts.to, subject: opts.subject, text: opts.text });
  } catch (e) { throw new Error(mailError(e, "SMTP")); }
}
