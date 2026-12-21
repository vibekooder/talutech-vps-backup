import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { BarList, DailyBars } from "@/components/charts";
import { getAppContext } from "@/lib/workspace";
import { label, LEAD_STATUSES } from "@/lib/constants";
import { APP_TIMEZONE } from "@/lib/format";
export const generateMetadata = titled("Analytics");

type A = { days: number; inquiries: { d: string; n: number }[]; by_channel: Record<string, number>; answered: number; unanswered: number; median_response_min: number | null;
  leads_by_status: Record<string, number>; new_leads: number; won_value_cents: number; appointments: Record<string, number>; online_bookings: number; ai: Record<string, number> };
const RANGES = [7, 30, 90] as const;
const duration = (m: number | null) => m == null ? "–" : m < 60 ? `${Math.round(m)} min` : m < 1440 ? `${(m / 60).toFixed(1)} h` : `${(m / 1440).toFixed(1)} d`;

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const t = await getT();
  const want = (await searchParams).days; const days = RANGES.find((r) => String(r) === want) ?? 30;
  const { supabase, current } = await getAppContext();
  const { data, error } = await supabase.rpc("workspace_analytics", { ws: current.id, days, tz: APP_TIMEZONE });
  if (error || !data) return (<div className="mx-auto max-w-5xl"><PageHeader title={t("Analytics")} /><p className="text-sm text-muted"><Tr s="Analytics is not set up yet. Run supabase/migrations/0010_analytics.sql in Supabase." /></p></div>);
  const a = data as A;
  const total = a.inquiries.reduce((s, x) => s + x.n, 0);
  const appt = a.appointments; const done = (appt.completed ?? 0), noShow = (appt.no_show ?? 0);
  const tiles = [["Inquiries", total], ["Median first reply", duration(a.median_response_min)], ["Waiting for a reply", a.unanswered], ["New leads", a.new_leads],
    ["Won value", `€${Math.round(a.won_value_cents / 100).toLocaleString("et-EE")}`], ["No-show rate", done + noShow ? `${Math.round((noShow / (done + noShow)) * 100)}%` : "–"]] as const;
  return (<div className="mx-auto max-w-5xl space-y-8">
    <PageHeader title={t("Analytics")} sub={t("Last {n} days", { n: days })} action={<nav className="flex rounded-md border border-line p-0.5 text-sm" aria-label={t("Period")}>{RANGES.map((r) => (
      <Link key={r} href={`/analytics?days=${r}`} aria-current={r === days ? "page" : undefined} className={`rounded px-3 py-1 ${r === days ? "bg-fg text-bg" : "text-muted hover:text-fg"}`}>{t("{n} days", { n: r })}</Link>))}</nav>} />
    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">{tiles.map(([l, v]) => (
      <div key={l} className="bg-bg p-4"><p className="text-2xl font-semibold tabular-nums">{v}</p><p className="text-sm text-muted">{t(l)}</p></div>))}</section>
    <section className="rounded-lg border border-line p-5"><h2 className="mb-4 text-sm font-medium"><Tr s="New inquiries per day" /></h2><DailyBars data={a.inquiries} label={t("New inquiries per day")} /></section>
    <div className="grid gap-6 lg:grid-cols-3">
      <section className="rounded-lg border border-line p-5"><h2 className="mb-4 text-sm font-medium"><Tr s="Where inquiries come from" /></h2>
        <BarList rows={[["email", "Email"], ["web_form", "Website & booking"], ["internal", "Added by team"]].map(([k, l]) => ({ label: l, n: a.by_channel[k] ?? 0 }))} /></section>
      <section className="rounded-lg border border-line p-5"><h2 className="mb-4 text-sm font-medium"><Tr s="Leads by status" /></h2>
        <BarList rows={LEAD_STATUSES.map((s) => ({ label: t(label(s)), n: a.leads_by_status[s] ?? 0 }))} /></section>
      <section className="rounded-lg border border-line p-5"><h2 className="mb-4 text-sm font-medium"><Tr s="Appointments" /></h2>
        <BarList rows={[["booked", "Upcoming"], ["completed", "Done"], ["no_show", "No-show"], ["cancelled", "Cancelled"]].map(([k, l]) => ({ label: l, n: appt[k] ?? 0 }))} />
        <p className="mt-3 text-xs text-muted">{t("{n} booked online by customers.", { n: a.online_bookings })}</p></section>
    </div>
    <section className="rounded-lg border border-line p-5"><h2 className="mb-4 text-sm font-medium"><Tr s="AI work done" /></h2>
      <BarList rows={[["draft_reply", "Reply drafts"], ["summarize", "Summaries"], ["qualify_lead", "Lead scores"]].map(([k, l]) => ({ label: l, n: a.ai[k] ?? 0 }))} /></section>
  </div>);
}
