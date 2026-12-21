import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Bot, CalendarCheck, Inbox, ShieldCheck, Users, Zap } from "lucide-react";
import { brand } from "@/lib/brand";
import { PLANS } from "@/lib/plans";
import { SiteFooter, SiteHeader } from "@/components/site";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: { absolute: `${brand.name} · ${t("Inquiries, bookings and replies for service businesses")}` }, description: t("One inbox for emails, website inquiries and online bookings. AI drafts the replies, you approve them. Built for car repair shops, salons, clinics and other service businesses.") };
}

const FEATURES = [
  [Inbox, "One inbox for everything", "Emails, website form inquiries and online bookings land in one place, each tied to the customer."],
  [Bot, "Replies drafted for you", "The AI reads the conversation and your price list, then drafts an answer with free times. Nothing goes out until you approve it."],
  [CalendarCheck, "Online booking", "Customers pick a free time on your booking page. Double bookings are impossible."],
  [Zap, "Agents that triage", "New inquiries are summarised, scored and marked urgent automatically. Spam closes itself."],
  [Users, "Built for a team", "Invite your front desk and mechanics, give each the right role, assign leads and tasks."],
  [ShieldCheck, "You own your data", "Export your customers, leads and bookings as CSV, or delete your workspace any time."],
] as const;

export default async function Home() {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (user) redirect("/dashboard");
  const t = await getT();
  return (<><SiteHeader />
    <main>
      <section className="mx-auto max-w-6xl px-6 pb-16 pt-20 sm:pt-28">
        <p className="mb-4 inline-flex rounded-full border border-line px-3 py-1 text-xs text-muted">{t("For car repair shops, salons, clinics and other service businesses")}</p>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">{t("Answer every customer. Book every job.")}</h1>
        <p className="mt-6 max-w-2xl text-lg text-muted">{t("{name} collects emails, website inquiries and bookings into one inbox, drafts the replies with AI and keeps your calendar full. You stay in control: nothing is sent without your OK.", { name: brand.name })}</p>
        <div className="mt-8 flex flex-wrap gap-3"><Link href="/signup" className="rounded-md bg-fg px-5 py-2.5 text-sm font-medium text-bg">{t("Start free")}</Link><a href="#features" className="rounded-md border border-line px-5 py-2.5 text-sm font-medium hover:bg-surface">{t("See how it works")}</a></div>
        <p className="mt-3 text-sm text-muted">{t("Free plan, no card required. Set up in 10 minutes.")}</p>
      </section>
      <section id="features" className="border-t border-line bg-surface"><div className="mx-auto grid max-w-6xl gap-px px-6 py-16 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(([Icon, title, d]) => (<div key={title} className="p-6"><Icon size={22} /><h2 className="mt-4 font-semibold">{t(title)}</h2><p className="mt-2 text-sm leading-6 text-muted">{t(d)}</p></div>))}</div></section>
      <section className="mx-auto max-w-6xl px-6 py-16"><h2 className="text-2xl font-semibold tracking-tight">{t("How it works")}</h2>
        <ol className="mt-8 grid gap-6 sm:grid-cols-3">{[["Connect your mailbox", "Gmail, Zone, Zoho or any IMAP mailbox. Add the booking link to your website."], ["Teach it your business", "Paste your services, prices and opening hours into the knowledge base."], ["Approve and send", "Open a conversation, check the drafted reply, press send. Book the job in one click."]].map(([title, d], i) => (
          <li key={title} className="rounded-lg border border-line p-6"><span className="text-sm text-muted">{t("Step {n}", { n: i + 1 })}</span><h3 className="mt-2 font-semibold">{t(title)}</h3><p className="mt-2 text-sm leading-6 text-muted">{t(d)}</p></li>))}</ol></section>
      <section id="pricing" className="border-t border-line"><div className="mx-auto max-w-6xl px-6 py-16"><h2 className="text-2xl font-semibold tracking-tight">{t("Pricing")}</h2><p className="mt-2 text-muted">{t("Start free. Upgrade when the AI saves you more time than it costs. Prices without VAT.")}</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{PLANS.map((p) => (<div key={p.id} className={`flex flex-col rounded-lg border p-6 ${p.id === "starter" ? "border-fg" : "border-line"}`}>
          <h3 className="font-semibold">{p.name}</h3><p className="mt-1 text-sm text-muted">{t(p.blurb)}</p>
          <p className="mt-4"><span className="text-3xl font-semibold">€{p.priceEur}</span><span className="text-sm text-muted"> / {t("month")}</span></p>
          <ul className="mt-4 flex-1 space-y-1.5 text-sm">{p.features.map((f) => <li key={f}>✓ {t(f)}</li>)}</ul>
          <Link href="/signup" className={`mt-6 rounded-md px-4 py-2 text-center text-sm font-medium ${p.id === "starter" ? "bg-fg text-bg" : "border border-line hover:bg-surface"}`}>{p.priceEur ? t("Start free, upgrade later") : t("Start free")}</Link></div>))}</div></div></section>
    </main><SiteFooter /></>);
}
