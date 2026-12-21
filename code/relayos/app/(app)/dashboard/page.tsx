import { getLocale } from "@/lib/i18n/server";
import { intlLocale } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, Inbox, ListChecks, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui";
import { activityLabel, label } from "@/lib/constants";
import { APP_TIMEZONE, fmtDate, fmtRelative } from "@/lib/format";
import { fmtSlot, zonedParts, zonedTimeToUtc } from "@/lib/booking/slots";
import { getAppContext } from "@/lib/workspace";
import { aiLimitFor } from "@/lib/ai/limits";
export const generateMetadata = titled("Dashboard");

function greeting(now: Date) { const h = zonedParts(now, APP_TIMEZONE).h; return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; }

export default async function DashboardPage() {
  const intl = intlLocale(await getLocale());
  const t = await getT();
  const { supabase, current, user } = await getAppContext(); const ws = current.id;
  const now = new Date(); const p = zonedParts(now, APP_TIMEZONE);
  const dayStart = zonedTimeToUtc(p.y, p.m, p.d, 0, 0, APP_TIMEZONE), dayEnd = zonedTimeToUtc(p.y, p.m, p.d + 1, 0, 0, APP_TIMEZONE);
  const count = (t: string, f?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const q = supabase.from(t).select("id", { count: "exact", head: true }).eq("workspace_id", ws); return (f ? f(q) : q).then((r: { count: number | null }) => r.count ?? 0); };
  const [leads, fresh, won, openConvs, openTasks, convs, logs, appts, dueTasks, profile] = await Promise.all([
    count("leads"), count("leads", (q) => q.eq("status", "new")), count("leads", (q) => q.eq("status", "won")),
    count("conversations", (q) => q.eq("status", "open")), count("tasks", (q) => q.eq("status", "open")),
    supabase.from("conversations").select("id,subject,customer_id,status,last_message_at,ai_draft_at,ai_urgency").eq("workspace_id", ws).order("last_message_at", { ascending: false }).limit(6),
    supabase.from("activity_logs").select("id,action,metadata,created_at").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(8),
    supabase.from("appointments").select("id,title,starts_at,ends_at,customer_id,conversation_id").eq("workspace_id", ws).eq("status", "booked").gte("starts_at", dayStart.toISOString()).lt("starts_at", dayEnd.toISOString()).order("starts_at"),
    supabase.from("tasks").select("id,title,due_at,lead_id").eq("workspace_id", ws).eq("status", "open").lt("due_at", dayEnd.toISOString()).order("due_at").limit(6),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle()]);
  const { data: aiUsed } = await supabase.rpc("ai_usage_this_month", { ws });
  const ids = [...new Set([...(convs.data ?? []), ...(appts.data ?? [])].map((c) => c.customer_id).filter(Boolean))] as string[];
  const { data: custs } = ids.length ? await supabase.from("customers").select("id,name").in("id", ids) : { data: [] };
  const who = (id: string | null) => (custs ?? []).find((x) => x.id === id)?.name ?? t("Unknown");
  const conversion = leads > 0 ? `${Math.round((won / leads) * 100)}%` : "–";
  const stats = [["New inquiries", fresh, "/leads?status=new"], ["Open conversations", openConvs, "/inbox"], ["Open tasks", openTasks, "/tasks"], ["Total leads", leads, "/leads"], ["Won", conversion, "/leads?status=won"], ["AI actions", `${aiUsed ?? 0}/${aiLimitFor(current.plan)}`, "/agents"]] as const;
  const firstName = profile.data?.full_name?.split(" ")[0];
  const quick = [["New lead", "/leads?new=1", UserPlus], ["Book appointment", "/calendar#new", CalendarPlus], ["Open inbox", "/inbox", Inbox], ["Tasks", "/tasks", ListChecks]] as const;
  const today = appts.data ?? [], due = dueTasks.data ?? [];

  return (<div className="mx-auto max-w-5xl space-y-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-sm text-muted">{fmtDate(now.toISOString())} · {current.name}</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">{t(greeting(now))}{firstName ? `, ${firstName}` : ""}</h1></div>
      <nav aria-label={t("Quick actions")} className="flex flex-wrap gap-2">{quick.map(([l, h, Icon]) => (
        <Link key={l} href={h} className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm hover:bg-surface"><Icon size={15} />{t(l)}</Link>))}</nav>
    </header>

    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">{stats.map(([l, v, h]) => (
      <Link key={l} href={h} className="bg-bg p-4 hover:bg-surface"><p className="text-2xl font-semibold tabular-nums">{v}</p><p className="text-sm text-muted">{t(l)}</p></Link>))}</section>

    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-lg border border-line"><h2 className="flex items-center justify-between border-b border-line px-4 py-3 text-sm font-medium"><Tr s="Today's appointments" /><Link href="/calendar" className="font-normal text-muted hover:text-fg"><Tr s="Calendar →" /></Link></h2>
        {today.length === 0 ? <p className="px-4 py-6 text-sm text-muted"><Tr s="Nothing booked today." /></p> : <ul className="divide-y divide-line">{today.map((a) => (
          <li key={a.id} className="flex gap-4 px-4 py-2.5 text-sm"><time className="w-12 shrink-0 font-medium tabular-nums">{fmtSlot(new Date(a.starts_at), APP_TIMEZONE, false, intl)}</time>
            <span className="min-w-0 truncate">{a.title}{a.customer_id && <span className="text-muted"> · {who(a.customer_id)}</span>}</span>
            {a.conversation_id && <Link href={`/inbox/${a.conversation_id}`} className="ml-auto shrink-0 text-muted hover:text-fg"><Tr s="Open" /></Link>}</li>))}</ul>}</section>
      <section className="rounded-lg border border-line"><h2 className="flex items-center justify-between border-b border-line px-4 py-3 text-sm font-medium"><Tr s="Due today" /><Link href="/tasks" className="font-normal text-muted hover:text-fg"><Tr s="All tasks →" /></Link></h2>
        {due.length === 0 ? <p className="px-4 py-6 text-sm text-muted"><Tr s="No tasks due. Nice." /></p> : <ul className="divide-y divide-line">{due.map((t) => { const late = t.due_at && new Date(t.due_at) < dayStart; return (
          <li key={t.id} className="flex justify-between gap-4 px-4 py-2.5 text-sm"><span className="min-w-0 truncate">{t.title}</span>{late ? <Badge tone="warn"><Tr s="Overdue" /></Badge> : <span className="shrink-0 text-xs text-muted"><Tr s="Today" /></span>}</li>); })}</ul>}</section>
    </div>

    <div className="grid gap-6 lg:grid-cols-2">
      <section><h2 className="mb-3 flex items-center justify-between text-sm font-medium"><Tr s="Latest conversations" /><Link href="/inbox" className="font-normal text-muted hover:text-fg"><Tr s="Inbox →" /></Link></h2>
        {(convs.data ?? []).length === 0 ? <p className="rounded-lg border border-dashed border-line px-4 py-6 text-sm text-muted"><Tr s="No conversations yet. Connect your mailbox or share your website form in" />{" "}<Link href="/settings" className="underline"><Tr s="Settings" /></Link>.</p> :
          <ul className="divide-y divide-line rounded-lg border border-line">{(convs.data ?? []).map((c) => (
            <li key={c.id}><Link href={`/inbox/${c.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface">
              <span className="min-w-0 flex-1 truncate"><span className="font-medium">{who(c.customer_id)}</span> <span className="text-muted">{c.subject}</span></span>
              {c.ai_urgency === "high" && c.status !== "closed" && <Badge tone="warn"><Tr s="Urgent" /></Badge>}{c.ai_draft_at && <Badge tone="good"><Tr s="Draft" /></Badge>}
              <span className="shrink-0 text-xs text-muted">{c.status === "open" ? fmtRelative(c.last_message_at, Date.now(), t) : t(label(c.status))}</span></Link></li>))}</ul>}</section>
      <section><h2 className="mb-3 text-sm font-medium"><Tr s="Recent activity" /></h2>
        {(logs.data ?? []).length === 0 ? <p className="text-sm text-muted"><Tr s="Activity will show up here." /></p> : <ol className="space-y-0 border-l border-line pl-4">{(logs.data ?? []).map((l) => (
          <li key={l.id} className="relative pb-3 text-sm before:absolute before:-left-[21px] before:top-1.5 before:h-2 before:w-2 before:rounded-full before:bg-line">
            <p className="truncate">{t(activityLabel(l.action))}{l.metadata?.title ? <span className="text-muted">: {String(l.metadata.title)}</span> : l.metadata?.from ? <span className="text-muted">: {String(l.metadata.from)}</span> : l.metadata?.email ? <span className="text-muted">: {String(l.metadata.email)}</span> : null}</p>
            <time className="text-xs text-muted" dateTime={l.created_at}>{fmtRelative(l.created_at, Date.now(), t)}</time></li>))}</ol>}</section>
    </div>
  </div>);
}
