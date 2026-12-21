import { NextResponse, type NextRequest } from "next/server";
import { billingEnabled, verifyWebhook } from "@/lib/billing/stripe";
import { syncSubscription } from "@/lib/billing/sync";
export const dynamic = "force-dynamic";

type Event = { type: string; data: { object: Record<string, unknown> & { id: string } } };

export async function POST(req: NextRequest) {
  if (!billingEnabled()) return NextResponse.json({ error: "billing disabled" }, { status: 404 });
  const payload = await req.text();
  if (!verifyWebhook(payload, req.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET!)) return NextResponse.json({ error: "bad signature" }, { status: 400 });
  const event = JSON.parse(payload) as Event; const o = event.data.object;
  try {
    if (event.type === "checkout.session.completed" && o.mode === "subscription" && typeof o.subscription === "string") {
      await syncSubscription(o.subscription, typeof o.client_reference_id === "string" ? o.client_reference_id : undefined);
    } else if (event.type.startsWith("customer.subscription.")) {
      await syncSubscription(o.id); // re-read from Stripe: events can arrive out of order
    }
  } catch (e) {
    console.error("stripe webhook", event.type, (e as Error).message);
    return NextResponse.json({ error: "sync failed" }, { status: 500 }); // Stripe retries
  }
  return NextResponse.json({ received: true });
}
