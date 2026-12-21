"use client";
import { useT } from "@/components/i18n";
import { Tr } from "@/components/i18n-bits";
import { useActionState, useState } from "react";
import { Badge, Button, Field, FormError, Select } from "@/components/ui";
import { checkMailNow, disconnectMailAccount, saveMailAccount } from "@/lib/actions/mail";
import { MAIL_PRESETS } from "@/lib/mail/format";

export type MailAccountView = { email_address: string; display_name: string | null; imap_host: string; imap_port: number; smtp_host: string; smtp_port: number;
  username: string; last_checked_at: string | null; last_error: string | null };

function Ok({ message }: { message?: string }) { return message ? <p role="status" className="text-sm text-muted">{message}</p> : null; }

export function MailSettings({ account, isAdmin, ready, checkedLabel }: { account: MailAccountView | null; isAdmin: boolean; ready: boolean; checkedLabel: string }) {
  const t = useT();
  const [editing, setEditing] = useState(!account);
  const [saveState, saveAction, saving] = useActionState(saveMailAccount, undefined);
  const [checkState, checkAction, checking] = useActionState(checkMailNow, undefined);
  const initialPreset = account ? MAIL_PRESETS.find((p) => p.imapHost === account.imap_host)?.id ?? "custom" : "zoho";
  const [presetId, setPresetId] = useState(initialPreset);
  const preset = MAIL_PRESETS.find((p) => p.id === presetId)!;
  const [hosts, setHosts] = useState({ imapHost: account?.imap_host ?? preset.imapHost, imapPort: account?.imap_port ?? preset.imapPort, smtpHost: account?.smtp_host ?? preset.smtpHost, smtpPort: account?.smtp_port ?? preset.smtpPort });
  const [email, setEmail] = useState(account?.email_address ?? ""); const [login, setLogin] = useState(account?.username ?? "");
  const pick = (id: string) => { setPresetId(id); const p = MAIL_PRESETS.find((x) => x.id === id)!; if (id !== "custom") setHosts({ imapHost: p.imapHost, imapPort: p.imapPort, smtpHost: p.smtpHost, smtpPort: p.smtpPort }); };

  if (!ready) return <p className="text-sm text-muted"><Tr s="Email is not enabled on this server yet. The server administrator needs to add SUPABASE_SERVICE_ROLE_KEY and re-run the deploy script." /></p>;

  return (<div className="space-y-4">
    {account && (<div className="space-y-2 rounded-md border border-line p-3 text-sm">
      <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{account.email_address}</span>{account.last_error ? <Badge tone="warn"><Tr s="Problem" /></Badge> : <Badge tone="good"><Tr s="Connected" /></Badge>}</p>
      <p className="text-muted">{t("Checked {d}. New emails become conversations in the inbox; replies you send go out from this address.", { d: checkedLabel })}</p>
      {account.last_error && <p className="text-danger">{account.last_error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <form action={checkAction}><Button type="submit" variant="outline" disabled={checking} className="h-8 px-3">{checking ? t("Checking…") : t("Check for new email")}</Button></form>
        {isAdmin && !editing && <Button type="button" variant="ghost" className="h-8 px-3" onClick={() => setEditing(true)}><Tr s="Change settings" /></Button>}
        {isAdmin && <form action={disconnectMailAccount}><Button type="submit" variant="ghost" className="h-8 px-3"><Tr s="Disconnect" /></Button></form>}
      </div>
      <FormError message={checkState?.error} /><Ok message={checkState?.ok} />
    </div>)}
    {!isAdmin && !account && <p className="text-sm text-muted"><Tr s="No mailbox connected. Ask an owner or admin to connect one." /></p>}
    {isAdmin && editing && (<form action={saveAction} className="space-y-4 rounded-md border border-line p-4">
      <div className="space-y-1.5"><label htmlFor="provider" className="text-sm font-medium"><Tr s="Email provider" /></label>
        <Select id="provider" value={presetId} onChange={(e) => pick(e.target.value)} className="w-full">{MAIL_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select>
        <p className="text-xs text-muted">{preset.note}</p></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Email address")} id="emailAddress" type="email" required value={email} onChange={(e) => { setEmail(e.target.value); if (!login || login === email) setLogin(e.target.value); }} placeholder={t("info@yourcompany.com")} />
        <Field label={t("Sender name (optional)")} id="displayName" defaultValue={account?.display_name ?? ""} maxLength={120} placeholder={t("Your company")} />
        <Field label={t("Login")} id="username" required value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="off" />
        <Field label={account ? t("Password (leave empty to keep)") : t("Password or app password")} id="password" type="password" autoComplete="new-password" required={!account} maxLength={500} />
      </div>
      <details open={presetId === "custom"} className="text-sm"><summary className="cursor-pointer text-muted"><Tr s="Server settings" /></summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_120px]">
          <Field label={t("IMAP server (incoming)")} id="imapHost" required value={hosts.imapHost} onChange={(e) => setHosts({ ...hosts, imapHost: e.target.value })} />
          <div className="space-y-1.5"><label htmlFor="imapPort" className="text-sm font-medium"><Tr s="Port" /></label><Select id="imapPort" name="imapPort" value={hosts.imapPort} onChange={(e) => setHosts({ ...hosts, imapPort: +e.target.value })} className="w-full"><option value={993}>993 (SSL)</option><option value={143}>143 (STARTTLS)</option></Select></div>
          <Field label={t("SMTP server (outgoing)")} id="smtpHost" required value={hosts.smtpHost} onChange={(e) => setHosts({ ...hosts, smtpHost: e.target.value })} />
          <div className="space-y-1.5"><label htmlFor="smtpPort" className="text-sm font-medium"><Tr s="Port" /></label><Select id="smtpPort" name="smtpPort" value={hosts.smtpPort} onChange={(e) => setHosts({ ...hosts, smtpPort: +e.target.value })} className="w-full"><option value={465}>465 (SSL)</option><option value={587}>587 (STARTTLS)</option></Select></div>
        </div></details>
      <p className="text-xs text-muted"><Tr s="We log in to both servers before saving. The password is encrypted on this server and is never shown again. Only email that arrives after connecting is imported; nothing is deleted from your mailbox." /></p>
      <FormError message={saveState?.error} /><Ok message={saveState?.ok} />
      {saveState?.warning && <p role="alert" className="text-sm text-danger">{saveState.warning}</p>}
      <div className="flex gap-2"><Button type="submit" disabled={saving}>{saving ? "Testing connection…" : account ? t("Save and test") : t("Connect mailbox")}</Button>
        {account && <Button type="button" variant="ghost" onClick={() => setEditing(false)}><Tr s="Cancel" /></Button>}</div>
    </form>)}
  </div>);
}
