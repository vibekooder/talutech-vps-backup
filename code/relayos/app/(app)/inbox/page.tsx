import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Button, Empty, PageHeader, statusTone } from "@/components/ui";
import { CONVERSATION_STATUSES, label } from "@/lib/constants";
import { escapeLike, fmtDateTime } from "@/lib/format";
import { getAppContext } from "@/lib/workspace";
export const generateMetadata = titled("Inbox");
export default async function InboxPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const t = await getT();
  const sp = await searchParams; const { supabase, current } = await getAppContext();
  const status = sp.status === "all" ? "all" : (CONVERSATION_STATUSES as readonly string[]).includes(sp.status ?? "") ? sp.status! : "open";
  const q = (sp.q ?? "").trim().slice(0, 100);
  let query = supabase.from("conversations").select("id,subject,status,channel,customer_id,last_message_at,ai_draft_at,ai_urgency").eq("workspace_id", current.id).order("last_message_at", { ascending: false }).limit(100);
  if (status !== "all") query = query.eq("status", status);
  if (q) query = query.ilike("subject", `%${escapeLike(q)}%`);
  const { data: convs } = await query;
  const ids = [...new Set((convs ?? []).map((c) => c.customer_id).filter(Boolean))];
  const { data: custs } = ids.length ? await supabase.from("customers").select("id,name,email").in("id", ids) : { data: [] };
  const tab = (s: string) => `/inbox?${new URLSearchParams({ status: s, ...(q && { q }) })}`;
  return (<div className="mx-auto max-w-4xl">
    <PageHeader title={t("Inbox")} sub={t("Emails, website inquiries and online bookings")} />
    <div className="mb-4 flex flex-wrap items-center gap-2"><nav className="flex gap-1" aria-label={t("Status")}>{["open", "pending", "closed", "all"].map((s) => (
      <Link key={s} href={tab(s)} aria-current={status === s ? "page" : undefined} className={`rounded-md px-3 py-1.5 text-sm ${status === s ? "bg-fg text-bg" : "text-muted hover:bg-line/50"}`}>{t(label(s))}</Link>))}</nav>
      <form className="ml-auto flex gap-2" role="search"><input type="hidden" name="status" value={status} /><input name="q" defaultValue={q} placeholder={t("Search")} aria-label={t("Search conversations")} className="h-9 w-48 rounded-md border border-line bg-bg px-3 text-sm" /><Button variant="outline" type="submit"><Tr s="Search" /></Button></form></div>
    {(convs ?? []).length === 0 ? <Empty title={t("No conversations here")}><Tr s="Inquiries from your website form show up in the inbox. Get your form link in Settings." /></Empty> : (
      <ul className="divide-y divide-line rounded-lg border border-line">{(convs ?? []).map((c) => { const cu = (custs ?? []).find((x) => x.id === c.customer_id); return (
        <li key={c.id}><Link href={`/inbox/${c.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-surface"><div className="min-w-0"><p className="truncate font-medium">{cu?.name ?? t("Unknown sender")}</p><p className="truncate text-sm text-muted">{c.subject}</p></div>
          <div className="flex shrink-0 flex-col items-end gap-1"><span className="flex gap-1">{c.ai_urgency === "high" && c.status !== "closed" && <Badge tone="warn"><Tr s="Urgent" /></Badge>}{c.ai_draft_at && <Badge tone="good"><Tr s="Draft ready" /></Badge>}<Badge tone={statusTone(c.status)}>{t(label(c.status))}</Badge></span><time className="text-xs text-muted" dateTime={c.last_message_at}>{fmtDateTime(c.last_message_at)}</time></div></Link></li>); })}</ul>)}
  </div>);
}
