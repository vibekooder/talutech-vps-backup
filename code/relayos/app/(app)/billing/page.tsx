import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { Badge, Button, PageHeader } from "@/components/ui";
import { getAppContext, getMembers } from "@/lib/workspace";
import { PLANS, planById } from "@/lib/plans";
import { aiLimitFor } from "@/lib/ai/limits";
import { billingEnabled } from "@/lib/billing/stripe";
import { openPortal, startCheckout } from "@/lib/actions/billing";
import { fmtDate } from "@/lib/format";
import { legal } from "@/lib/brand";
export const generateMetadata = titled("Billing");

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const t = await getT();
  const { status } = await searchParams;
  const { supabase, current } = await getAppContext();
  const [{ data: ws }, members, { data: aiUsed }] = await Promise.all([
    supabase.from("workspaces").select("plan,subscription_status,current_period_end,cancel_at_period_end,stripe_subscription_id").eq("id", current.id).single(),
    getMembers(supabase, current.id), supabase.rpc("ai_usage_this_month", { ws: current.id })]);
  const plan = planById(ws?.plan ?? current.plan); const enabled = billingEnabled(); const owner = current.role === "owner";
  const meter = (used: number, max: number) => <span className="mt-2 block h-1.5 rounded-full bg-surface"><span className="block h-1.5 rounded-full bg-fg" style={{ width: `${Math.min(100, (used / max) * 100)}%` }} /></span>;
  return (<div className="mx-auto max-w-5xl space-y-8">
    <PageHeader title={t("Billing")} sub={t("{name} is on the {plan} plan.", { name: current.name, plan: t(plan.name) })} action={enabled && owner && ws?.stripe_subscription_id ? <form action={openPortal}><Button variant="outline" type="submit">Invoices &amp; payment method</Button></form> : undefined} />
    {status === "success" && <p role="status" className="rounded-md border border-line bg-surface p-3 text-sm"><Tr s="Thank you! Your plan updates in a few seconds; refresh if it still shows the old plan." /></p>}
    {status === "cancelled" && <p role="status" className="rounded-md border border-line bg-surface p-3 text-sm"><Tr s="Checkout was cancelled. Nothing was charged." /></p>}
    {!enabled && <p className="rounded-md border border-line bg-surface p-3 text-sm"><Tr s="Paid plans open soon. Until then everything runs on the Free plan. Need more now? Write to" />{" "}<a href={`mailto:${legal.email}`} className="underline">{legal.email}</a>.</p>}
    {ws?.subscription_status === "past_due" && <p role="alert" className="rounded-md border border-danger p-3 text-sm text-danger"><Tr s="The last payment failed. Update your payment method to keep your plan." /></p>}

    <section className="grid gap-4 sm:grid-cols-3">
      <div className="rounded-lg border border-line p-4"><p className="text-sm text-muted"><Tr s="Plan" /></p><p className="mt-1 text-xl font-semibold">{t(plan.name)} {ws?.cancel_at_period_end && <Badge tone="warn"><Tr s="Ends" /></Badge>}</p>
        <p className="text-sm text-muted">{plan.priceEur ? `€${plan.priceEur} / ${t("month")}` : t("Free")}{ws?.current_period_end && ` · ${t(ws.cancel_at_period_end ? "ends {d}" : "renews {d}", { d: fmtDate(ws.current_period_end) })}`}</p></div>
      <div className="rounded-lg border border-line p-4"><p className="text-sm text-muted"><Tr s="AI actions this month" /></p><p className="mt-1 text-xl font-semibold tabular-nums">{aiUsed ?? 0} / {aiLimitFor(plan.id)}</p>{meter(aiUsed ?? 0, aiLimitFor(plan.id))}</div>
      <div className="rounded-lg border border-line p-4"><p className="text-sm text-muted"><Tr s="Users" /></p><p className="mt-1 text-xl font-semibold tabular-nums">{members.length} / {plan.seats}</p>{meter(members.length, plan.seats)}</div>
    </section>

    <section><h2 className="mb-4 text-sm font-medium"><Tr s="Plans" />{" "}<span className="font-normal text-muted"><Tr s="· prices without VAT, cancel any time" /></span></h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{PLANS.map((p) => { const isCurrent = p.id === plan.id; return (
        <div key={p.id} className={`flex flex-col rounded-lg border p-5 ${isCurrent ? "border-fg" : "border-line"}`}>
          <div className="flex items-center justify-between"><h3 className="font-semibold">{t(p.name)}</h3>{isCurrent && <Badge tone="good"><Tr s="Current" /></Badge>}</div>
          <p className="mt-3"><span className="text-2xl font-semibold">€{p.priceEur}</span><span className="text-sm text-muted">{" "}<Tr s="/ month" /></span></p>
          <ul className="mt-3 flex-1 space-y-1 text-sm text-muted">{p.features.map((f) => <li key={f}>✓ {t(f)}</li>)}</ul>
          {!isCurrent && p.id !== "free" && enabled && owner && <form action={startCheckout} className="mt-4"><input type="hidden" name="plan" value={p.id} /><Button type="submit" className="w-full">{plan.priceEur ? t("Switch") : t("Upgrade")}</Button></form>}
          {!isCurrent && p.id === "free" && enabled && owner && ws?.stripe_subscription_id && <form action={openPortal} className="mt-4"><Button variant="outline" type="submit" className="w-full"><Tr s="Cancel subscription" /></Button></form>}
        </div>); })}</div>
      {enabled && !owner && <p className="mt-3 text-sm text-muted"><Tr s="Only the workspace owner can change the plan." /></p>}</section>
  </div>);
}
