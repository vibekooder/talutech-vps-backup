import { getLocale } from "@/lib/i18n/server";
import { intlLocale } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { NewAppointmentForm } from "@/components/booking";
import { setAppointmentStatus } from "@/lib/actions/booking";
import { loadBooking } from "@/lib/booking/data";
import { dayKey, fmtDay, fmtSlot, freeSlots, zonedParts } from "@/lib/booking/slots";
import { label } from "@/lib/constants";
import { getAppContext } from "@/lib/workspace";
export const generateMetadata = titled("Calendar");

type Appt = { id: string; title: string; notes: string | null; starts_at: string; ends_at: string; status: string; source: string; customer_id: string | null; conversation_id: string | null; lead_id: string | null };
export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ past?: string; date?: string; time?: string }> }) {
  const intl = intlLocale(await getLocale());
  const t = await getT();
  const sp = await searchParams; const past = sp.past === "1";
  const preDate = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date : undefined, preTime = /^\d{2}:\d{2}$/.test(sp.time ?? "") ? sp.time : undefined;
  const { supabase, current } = await getAppContext();
  const now = new Date();
  const { settings, busy, configured } = await loadBooking(supabase, current.id, now);
  const q = supabase.from("appointments").select("id,title,notes,starts_at,ends_at,status,source,customer_id,conversation_id,lead_id").eq("workspace_id", current.id);
  const { data } = past ? await q.lt("starts_at", now.toISOString()).order("starts_at", { ascending: false }).limit(100)
    : await q.gte("ends_at", now.toISOString()).neq("status", "cancelled").order("starts_at").limit(200);
  const appts = (data ?? []) as Appt[];
  const ids = [...new Set(appts.map((a) => a.customer_id).filter(Boolean))] as string[];
  const { data: custs } = ids.length ? await supabase.from("customers").select("id,name,email,phone").in("id", ids) : { data: [] };
  const cust = new Map((custs ?? []).map((c) => [c.id, c]));
  const tz = settings.timezone;
  const days = new Map<string, Appt[]>(); for (const a of appts) { const k = dayKey(new Date(a.starts_at), tz); days.set(k, [...(days.get(k) ?? []), a]); }
  const canWrite = current.role !== "viewer";
  const next = freeSlots(settings, busy, now, 6);
  const Status = ({ a, to, children }: { a: Appt; to: string; children: React.ReactNode }) => (<form action={setAppointmentStatus}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="status" value={to} />
    <button className="text-xs text-muted hover:text-fg">{children}</button></form>);
  return (<div className="mx-auto max-w-3xl space-y-8">
    <PageHeader title={t("Calendar")} sub={`${past ? t("Past appointments") : t("{n} upcoming", { n: appts.filter((a) => a.status === "booked").length })} · ${t("times in {tz}", { tz })}`}
      action={<Link href={past ? "/calendar" : "/calendar?past=1"} className="text-sm underline">{past ? t("Upcoming") : t("Past")}</Link>} />
    {!configured && <p className="rounded-md border border-line p-3 text-sm text-muted"><Tr s="Using default opening hours (Mon–Fri 09:00–17:00). Set your own hours and turn on online booking in" />{" "}<Link href="/settings#booking" className="underline"><Tr s="Settings" /></Link>.</p>}
    {!past && next.length > 0 && <section className="space-y-2"><h2 className="text-sm font-medium">{t("Next free times")} {canWrite && <span className="font-normal text-muted"><Tr s="· click one to book it" /></span>}</h2>
      <p className="flex flex-wrap gap-2">{next.map((s) => { const p = zonedParts(s.start, tz); const q = new URLSearchParams({ date: `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`, time: `${String(p.h).padStart(2, "0")}:${String(p.min).padStart(2, "0")}` });
        return canWrite ? <Link key={s.start.toISOString()} href={`/calendar?${q}#new`} className="rounded-md border border-line px-2.5 py-1 text-sm hover:border-fg hover:bg-surface">{fmtSlot(s.start, tz, true, intl)}</Link>
          : <span key={s.start.toISOString()} className="rounded-md border border-line px-2.5 py-1 text-sm">{fmtSlot(s.start, tz, true, intl)}</span>; })}</p></section>}
    {days.size === 0 ? <Empty title={past ? t("No past appointments") : t("Nothing booked")}>{past ? t("Completed and missed appointments show here.") : t("Book one below, from a conversation, or let customers book online.")}</Empty> :
      [...days.entries()].map(([k, list]) => (<section key={k} className="space-y-2"><h2 className="text-sm font-medium">{fmtDay(new Date(list[0].starts_at), tz, intl)}</h2>
        <ul className="divide-y divide-line rounded-lg border border-line">{list.map((a) => { const c = a.customer_id ? cust.get(a.customer_id) : null; return (
          <li key={a.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 text-sm">
            <time dateTime={a.starts_at} className="w-24 shrink-0 tabular-nums">{fmtSlot(new Date(a.starts_at), tz, false, intl)}–{fmtSlot(new Date(a.ends_at), tz, false, intl)}</time>
            <div className="min-w-0 flex-1"><p className="font-medium">{a.title} {a.status !== "booked" && <Badge>{t(label(a.status.replace("_", " ")))}</Badge>} {a.source === "public" && <Badge tone="good"><Tr s="Online" /></Badge>}</p>
              <p className="text-muted">{c ? [c.name, c.email, c.phone].filter(Boolean).join(" · ") : t("No customer")}{a.conversation_id && <> · <Link href={`/inbox/${a.conversation_id}`} className="underline"><Tr s="Conversation" /></Link></>}</p>
              {a.notes && <p className="mt-1 whitespace-pre-wrap text-muted">{a.notes}</p>}</div>
            {canWrite && a.status === "booked" && <div className="flex gap-3">{new Date(a.starts_at) <= now && <><Status a={a} to="completed"><Tr s="Done" /></Status><Status a={a} to="no_show"><Tr s="No-show" /></Status></>}<Status a={a} to="cancelled"><Tr s="Cancel" /></Status></div>}
          </li>); })}</ul></section>))}
    {canWrite && !past && <section id="new" className="scroll-mt-6 space-y-2"><h2 className="text-sm font-medium"><Tr s="New appointment" /></h2><NewAppointmentForm key={`${preDate}-${preTime}`} defaultDuration={settings.slot_minutes} defaultDate={preDate} defaultTime={preTime} />
      <p className="text-xs text-muted">Date and time are in {tz}. Overlapping bookings are refused automatically.</p></section>}
  </div>);
}
