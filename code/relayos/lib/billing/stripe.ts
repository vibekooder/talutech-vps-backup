import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PlanId } from "@/lib/plans";

// Minimal Stripe REST client (no SDK dependency). Billing stays off until the keys are set.
type Paid = Exclude<PlanId, "free">;
const PRICE_ENV: Record<Paid, string> = { starter: "STRIPE_PRICE_STARTER", pro: "STRIPE_PRICE_PRO", business: "STRIPE_PRICE_BUSINESS" };
export const billingEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET && process.env.STRIPE_PRICE_STARTER);
export const priceFor = (plan: Paid) => process.env[PRICE_ENV[plan]] ?? "";
export function planForPrice(priceId: string): PlanId | null {
  for (const [plan, env] of Object.entries(PRICE_ENV)) if (process.env[env] && process.env[env] === priceId) return plan as PlanId;
  return null;
}

/** Flattens nested params into Stripe's form encoding: a[b][0]=c */
export function formEncode(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v == null) return [];
    if (typeof v === "object") return formEncode(Array.isArray(v) ? Object.fromEntries(v.map((x, i) => [i, x])) : (v as Record<string, unknown>), key);
    return [`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`];
  });
}

export async function stripe<T = Record<string, unknown>>(method: "GET" | "POST", path: string, params: Record<string, unknown> = {}, idempotencyKey?: string): Promise<T> {
  const body = formEncode(params).join("&");
  const url = `https://api.stripe.com/v1/${path}${method === "GET" && body ? `?${body}` : ""}`;
  const res = await fetch(url, {
    method, signal: AbortSignal.timeout(20_000), cache: "no-store",
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded", ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }) },
    body: method === "POST" ? body : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error?.message ?? `Stripe error ${res.status}`);
  return json as T;
}

/** Verifies the Stripe-Signature header (v1 HMAC-SHA256, 5 minute tolerance). */
export function verifyWebhook(payload: string, header: string | null, secret: string, now = Math.floor(Date.now() / 1000)): boolean {
  if (!header) return false;
  const items = header.split(",");
  const t = Number(items.find((p) => p.startsWith("t="))?.slice(2));
  if (!t || Math.abs(now - t) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return items.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3))
    .some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}
