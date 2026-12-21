// Pure helpers for email handling (no I/O), covered by tests/mail.test.ts.

export type MailPreset = { id: string; label: string; imapHost: string; imapPort: number; smtpHost: string; smtpPort: number; note: string };
export const MAIL_PRESETS: MailPreset[] = [
  { id: "zoho", label: "Zoho Mail (EU)", imapHost: "imap.zoho.eu", imapPort: 993, smtpHost: "smtp.zoho.eu", smtpPort: 465, note: "In Zoho Mail turn on IMAP access (Settings → Mail Accounts → IMAP). With 2-factor login, create an application-specific password at accounts.zoho.eu and use it here." },
  { id: "zone", label: "Zone.ee", imapHost: "imap.zone.eu", imapPort: 993, smtpHost: "smtp.zone.eu", smtpPort: 465, note: "Use the full email address and the mailbox password from Zone's control panel." },
  { id: "gmail", label: "Gmail / Google Workspace", imapHost: "imap.gmail.com", imapPort: 993, smtpHost: "smtp.gmail.com", smtpPort: 465, note: "Turn on 2-step verification and create an app password at myaccount.google.com/apppasswords. Your normal password will not work." },
  { id: "custom", label: "Other provider", imapHost: "", imapPort: 993, smtpHost: "", smtpPort: 465, note: "Find the IMAP and SMTP server names in your email provider's help pages." },
];

export function replySubject(subject: string): string {
  const s = subject.trim() || "Your message";
  return /^(re|vs|sv|aw)\s*:/i.test(s) ? s : `Re: ${s}`;
}

/** Subject for a new conversation: strip reply/forward prefixes, keep it within the 200 char column limit. */
export function cleanSubject(subject: string | undefined | null): string {
  const s = (subject ?? "").replace(/^\s*((re|fw|fwd|vs|sv|aw)\s*:\s*)+/i, "").replace(/\s+/g, " ").trim();
  return (s || "(no subject)").slice(0, 200);
}

/** Drops the quoted previous messages that mail apps append below a reply. */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const joined = (l + " " + (lines[i + 1] ?? "")).trim();
    if (/^-{2,}\s*(original message|algne kiri|forwarded message)/i.test(l.trim())) break;
    if (l.trim().length < 250 && /(\d|@)/.test(l) && /(wrote|kirjutas|kirjutab|schrieb|écrit|escribió):\s*$/i.test(l.trim())) break;
    if (/^(on|kuupäeval)\b.{0,200}(wrote|kirjutas):\s*$/i.test(joined) && !/^>/.test(l)) break;
    if (/^from:\s.+/i.test(l.trim()) && /^(sent|date|saadetud):/i.test((lines[i + 1] ?? "").trim())) break;
    if (/^>/.test(l)) continue;
    out.push(l);
  }
  const res = out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return res || text.trim();
}

/** True for auto-replies, bounces and bulk mail that must not open conversations or get answers. */
export function isAutomated(h: { from?: string; autoSubmitted?: string; precedence?: string; listId?: string; listUnsubscribe?: string; xAutoResponseSuppress?: string }): boolean {
  const from = (h.from ?? "").toLowerCase();
  if (/^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounce)[@+.-]/.test(from)) return true;
  if (h.autoSubmitted && h.autoSubmitted.toLowerCase() !== "no") return true;
  if (h.precedence && /^(bulk|junk|list|auto_reply)$/i.test(h.precedence.trim())) return true;
  if (h.listId || h.listUnsubscribe) return true;
  if (h.xAutoResponseSuppress && /all|oof|autoreply/i.test(h.xAutoResponseSuppress)) return true;
  return false;
}

/** Message-IDs from In-Reply-To and References, newest first, without angle brackets. */
export function threadIds(inReplyTo?: string | null, references?: string | string[] | null): string[] {
  const refs = Array.isArray(references) ? references.join(" ") : references ?? "";
  const all = `${inReplyTo ?? ""} ${refs}`.match(/<[^<>\s]+>|[^\s<>]+@[^\s<>]+/g) ?? [];
  const ids = all.map((x) => x.replace(/^<|>$/g, ""));
  return [...new Set(ids.reverse())].slice(0, 50);
}

export const bracket = (id: string) => (id.startsWith("<") ? id : `<${id}>`);

export function clampBody(text: string, max = 10000): string {
  const t = text.trim() || "(empty message)";
  return t.length > max ? t.slice(0, max - 20) + "\n…[truncated]" : t;
}
