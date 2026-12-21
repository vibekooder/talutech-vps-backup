import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { Badge, Button, Field, PageHeader, Select } from "@/components/ui";
import { CopyButton, InviteForm } from "@/components/team";
import { DeleteAccount, DeleteWorkspace, PasswordForm, ProfileForm } from "@/components/account";
import { changeMemberRole, leaveWorkspace, removeMember, revokeInvitation } from "@/lib/actions/team";
import { renameWorkspace, rotateIntakeKey } from "@/lib/actions/crm";
import { brand } from "@/lib/brand";
import { label } from "@/lib/constants";
import { getAppContext, getMembers } from "@/lib/workspace";
import { aiLimitFor } from "@/lib/ai/limits";
import { aiConfigured, aiModel } from "@/lib/ai/openai";
import { MailSettings, type MailAccountView } from "@/components/mail-settings";
import { adminConfigured } from "@/lib/supabase/admin";
import { encryptionConfigured } from "@/lib/mail/crypto";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { BookingSettingsForm } from "@/components/booking";
import { loadBooking } from "@/lib/booking/data";
import { WEEKDAYS } from "@/lib/booking/slots";
export const generateMetadata = titled("Settings");
export default async function SettingsPage() {
  const t = await getT();
  const { supabase, current, user } = await getAppContext();
  const [{ data: ws }, members] = await Promise.all([supabase.from("workspaces").select("intake_key").eq("id", current.id).single(), getMembers(supabase, current.id)]);
  const { data: aiUsed } = await supabase.rpc("ai_usage_this_month", { ws: current.id });
  const { data: mail } = await supabase.from("mail_accounts").select("email_address,display_name,imap_host,imap_port,smtp_host,smtp_port,username,last_checked_at,last_error").eq("workspace_id", current.id).maybeSingle();
  const mailAccount = (mail as MailAccountView | null) ?? null;
  const { settings: booking } = await loadBooking(supabase, current.id);
  const isAdmin = ["owner", "admin"].includes(current.role);
  const { data: me } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const { data: invites } = isAdmin ? await supabase.from("invitations").select("id,email,role,token,expires_at").eq("workspace_id", current.id).is("accepted_at", null).order("created_at", { ascending: false }) : { data: [] };
  const url = `${brand.siteUrl}/f/${ws?.intake_key}`; const api = `${brand.siteUrl}/api/intake/${ws?.intake_key}`;
  const snippet = `curl -X POST ${api} \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"Jane","email":"jane@example.com","message":"Hello"}'`;
  const NAV = [["account", "Your account"], ["workspace", "Workspace"], ["email", "Email"], ["booking", "Booking"], ["form", "Website form"], ["ai", "AI usage"], ["team", "Team"], ["data", "Data & deletion"]];
  return (<div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[160px_1fr]">
    <nav aria-label={t("Settings sections")} className="hidden lg:block"><ul className="sticky top-6 space-y-0.5 text-sm">{NAV.map(([id, l]) => <li key={id}><a href={`#${id}`} className="block rounded-md px-2.5 py-1.5 text-muted hover:bg-surface hover:text-fg">{t(l)}</a></li>)}</ul></nav>
    <div className="min-w-0 max-w-3xl space-y-10"><PageHeader title={t("Settings")} />
    <section id="account" className="scroll-mt-6 space-y-4"><h2 className="font-medium"><Tr s="Your account" /></h2>
      <ProfileForm name={me?.full_name ?? ""} email={user.email ?? ""} />
      <div className="space-y-2 border-t border-line pt-4"><h3 className="text-sm font-medium"><Tr s="Password" /></h3><PasswordForm /></div></section>
    <section id="workspace" className="scroll-mt-6 space-y-3"><h2 className="font-medium"><Tr s="Workspace" /></h2>
      <form action={renameWorkspace} className="flex items-end gap-3"><div className="flex-1"><Field label={t("Name")} id="name" defaultValue={current.name} required minLength={2} maxLength={80} disabled={!isAdmin} /></div>{isAdmin && <Button type="submit"><Tr s="Save" /></Button>}</form></section>
    <section id="email" className="scroll-mt-6 space-y-3"><h2 className="font-medium"><Tr s="Email" /></h2>
      <p className="text-sm text-muted"><Tr s="Connect your business mailbox. Incoming emails land in the inbox, and replies you approve are sent from your own address." /></p>
      <MailSettings account={mailAccount} isAdmin={isAdmin} ready={adminConfigured() && encryptionConfigured()} checkedLabel={mailAccount?.last_checked_at ? fmtDateTime(mailAccount.last_checked_at) : "not yet"} /></section>
    <section id="booking" className="space-y-3 scroll-mt-6"><h2 className="font-medium"><Tr s="Booking" /></h2>
      <p className="text-sm text-muted"><Tr s="Opening hours decide which times are offered in conversations, in AI reply drafts and on your online booking page." /></p>
      <BookingSettingsForm initial={booking} weekdays={WEEKDAYS} isAdmin={isAdmin} bookingUrl={`${brand.siteUrl}/b/${ws?.intake_key}`} /></section>
    <section id="form" className="scroll-mt-6 space-y-3"><h2 className="font-medium"><Tr s="Website contact form" /></h2>
      <p className="text-sm text-muted"><Tr s="Share this link, or post to the endpoint from your own website. Each submission creates a contact, a lead and a conversation in your inbox." /></p>
      <div className="space-y-1.5"><p className="text-sm font-medium"><Tr s="Hosted form" /></p><code className="block break-all rounded-md border border-line bg-surface p-3 text-sm">{url}</code></div>
      <div className="space-y-1.5"><p className="text-sm font-medium"><Tr s="API endpoint" /></p><pre className="overflow-x-auto rounded-md border border-line bg-surface p-3 text-xs">{snippet}</pre></div>
      {isAdmin && <details className="rounded-md border border-line p-3 text-sm"><summary className="cursor-pointer list-none"><Tr s="Replace form link…" /></summary><form action={rotateIntakeKey} className="mt-3 space-y-2"><p className="text-muted"><Tr s="The current link and endpoint stop working immediately. Update them on your website." /></p><Button type="submit" variant="outline"><Tr s="Yes, replace the link" /></Button></form></details>}</section>
    <section id="ai" className="scroll-mt-6 space-y-2"><h2 className="font-medium"><Tr s="AI usage" /></h2>
      <p className="text-sm"><span className="text-2xl font-semibold tabular-nums">{aiUsed ?? 0}</span> <span className="text-muted">{t("of {max} AI actions used this month on the {plan} plan.", { max: aiLimitFor(current.plan), plan: t(label(current.plan)) })}</span></p>
      <p className="text-sm text-muted">{aiConfigured() ? t("Model: {m}.", { m: aiModel() }) : t("AI is not configured on this server (OPENAI_API_KEY missing).")} {t("Each draft, summary or qualification counts as one action.")}</p></section>
    <section id="team" className="scroll-mt-6 space-y-4"><div><h2 className="font-medium"><Tr s="Team" /></h2><p className="text-sm text-muted">{t(members.length === 1 ? "{n} person in {ws}." : "{n} people in {ws}.", { n: members.length, ws: current.name })}</p></div>
      {isAdmin && <InviteForm canInviteAdmin={current.role === "owner"} />}
      <ul className="divide-y divide-line rounded-lg border border-line">{members.map((m) => (<li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-medium uppercase">{(m.name || m.email).slice(0, 1)}</span>
        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{m.name}{m.id === user.id && <span className="font-normal text-muted">{" "}<Tr s="(you)" /></span>}</span><span className="block truncate text-muted">{m.email}</span></span>
        {current.role === "owner" && m.id !== user.id ? (<>
          <form action={changeMemberRole} className="flex items-center gap-2"><input type="hidden" name="userId" value={m.id} />
            <Select name="role" defaultValue={m.role} aria-label={t("Role of {name}", { name: m.name })}>{["owner", "admin", "member", "viewer"].map((r) => <option key={r} value={r}>{t(label(r))}</option>)}</Select>
            <Button variant="outline" type="submit"><Tr s="Save" /></Button></form>
          <form action={removeMember}><input type="hidden" name="userId" value={m.id} /><Button variant="ghost" type="submit" className="text-danger"><Tr s="Remove" /></Button></form></>)
          : <Badge>{t(label(m.role))}</Badge>}</li>))}</ul>
      {isAdmin && (invites ?? []).length > 0 && <div className="space-y-2"><h3 className="text-sm font-medium"><Tr s="Pending invitations" /></h3>
        <ul className="divide-y divide-line rounded-lg border border-line">{(invites ?? []).map((i) => { const expired = new Date(i.expires_at) < new Date(); return (<li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
          <span className="min-w-0 flex-1"><span className="block truncate">{i.email}</span><span className="text-xs text-muted">{t(label(i.role))} · {expired ? "expired" : `expires ${fmtDate(i.expires_at)}`}</span></span>
          {!expired && <CopyButton text={`${brand.siteUrl}/invite/${i.token}`} />}
          <form action={revokeInvitation}><input type="hidden" name="id" value={i.id} /><Button variant="ghost" type="submit">{expired ? t("Remove") : t("Cancel")}</Button></form></li>); })}</ul></div>}
      {current.role !== "owner" && <form action={leaveWorkspace}><Button variant="outline" type="submit"><Tr s="Leave workspace" /></Button></form>}
    </section>
    <section id="data" className="scroll-mt-6 space-y-4"><h2 className="font-medium">{t("Data & deletion")}</h2>
      {isAdmin && <div className="space-y-2"><p className="text-sm text-muted"><Tr s="Download your data as CSV (opens in Excel, Numbers, Google Sheets)." /></p>
        <div className="flex flex-wrap gap-2">{[["customers", "Customers"], ["leads", "Leads"], ["appointments", "Appointments"], ["tasks", "Tasks"]].map(([k, l]) => <a key={k} href={`/api/export?kind=${k}`} className="inline-flex h-9 items-center rounded-md border border-line px-3 text-sm hover:bg-surface">{t(l)}.csv</a>)}</div></div>}
      {current.role === "owner" && <DeleteWorkspace name={current.name} />}
      <DeleteAccount />
    </section></div></div>);
}
