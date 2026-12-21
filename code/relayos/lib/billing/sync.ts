import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { planForPrice, stripe } from "@/lib/billing/stripe";

type Sub = { id: string; customer: string; status: string; cancel_at_period_end: boolean; current_period_end?: number; metadata?: Record<string, string>;
  items: { data: { price: { id: string }; current_period_end?: number }[] } };
const ACTIVE = ["active", "trialing", "past_due"]; // past_due keeps access while Stripe retries the card

/** Writes the subscription state onto its workspace. Idempotent: safe to run for every webhook, in any order. */
export async function syncSubscription(subOrId: Sub | string, workspaceHint?: string) {
  const sub = typeof subOrId === "string" ? await stripe<Sub>("GET", `subscriptions/${subOrId}`) : subOrId;
  const db = createAdminClient();
  const ws = workspaceHint ?? sub.metadata?.workspace_id
    ?? (await db.from("workspaces").select("id").eq("stripe_customer_id", sub.customer).maybeSingle()).data?.id;
  if (!ws) throw new Error(`no workspace for customer ${sub.customer}`);
  const item = sub.items.data[0];
  const plan = ACTIVE.includes(sub.status) ? planForPrice(item?.price.id ?? "") ?? "free" : "free";
  const end = item?.current_period_end ?? sub.current_period_end;
  const { error } = await db.from("workspaces").update({
    plan, stripe_customer_id: sub.customer, stripe_subscription_id: sub.status === "canceled" ? null : sub.id, subscription_status: sub.status,
    current_period_end: end ? new Date(end * 1000).toISOString() : null, cancel_at_period_end: sub.cancel_at_period_end,
  }).eq("id", ws);
  if (error) throw new Error(error.message);
  return { ws, plan };
}
