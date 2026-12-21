"use server";
import { redirect } from "next/navigation";
import { getAppContext } from "@/lib/workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { billingEnabled, priceFor, stripe } from "@/lib/billing/stripe";
import { brand } from "@/lib/brand";

async function ownerContext() {
  const ctx = await getAppContext();
  if (ctx.current.role !== "owner") throw new Error("Only owners can manage billing.");
  if (!billingEnabled()) throw new Error("Payments are not enabled yet.");
  return ctx;
}
async function customerFor(wsId: string, wsName: string, email?: string): Promise<string> {
  const db = createAdminClient();
  const { data } = await db.from("workspaces").select("stripe_customer_id").eq("id", wsId).single();
  if (data?.stripe_customer_id) return data.stripe_customer_id;
  const c = await stripe<{ id: string }>("POST", "customers", { name: wsName, email, metadata: { workspace_id: wsId } }, `customer-${wsId}`);
  await db.from("workspaces").update({ stripe_customer_id: c.id }).eq("id", wsId);
  return c.id;
}

export async function startCheckout(fd: FormData) {
  const { current, user } = await ownerContext();
  const plan = String(fd.get("plan"));
  if (plan !== "starter" && plan !== "pro" && plan !== "business") throw new Error("Unknown plan.");
  const price = priceFor(plan);
  if (!price) throw new Error("This plan is not available yet.");
  const db = createAdminClient();
  const { data: ws } = await db.from("workspaces").select("stripe_subscription_id").eq("id", current.id).single();
  if (ws?.stripe_subscription_id) return openPortal(); // already subscribed: change plan in the portal
  const customer = await customerFor(current.id, current.name, user.email);
  const s = await stripe<{ url: string }>("POST", "checkout/sessions", {
    mode: "subscription", customer, client_reference_id: current.id, line_items: [{ price, quantity: 1 }],
    subscription_data: { metadata: { workspace_id: current.id } }, allow_promotion_codes: true, billing_address_collection: "required",
    tax_id_collection: { enabled: true }, customer_update: { name: "auto", address: "auto" },
    success_url: `${brand.siteUrl}/billing?status=success`, cancel_url: `${brand.siteUrl}/billing?status=cancelled`,
  });
  redirect(s.url);
}

export async function openPortal() {
  const { current, user } = await ownerContext();
  const customer = await customerFor(current.id, current.name, user.email);
  const s = await stripe<{ url: string }>("POST", "billing_portal/sessions", { customer, return_url: `${brand.siteUrl}/billing` });
  redirect(s.url);
}
