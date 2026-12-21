import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { formEncode, verifyWebhook } from "@/lib/billing/stripe";

describe("stripe helpers", () => {
  it("form-encodes nested params like Stripe expects", () => {
    expect(formEncode({ mode: "subscription", line_items: [{ price: "p_1", quantity: 1 }], meta: { a: "b c" }, skip: undefined }))
      .toEqual(["mode=subscription", "line_items%5B0%5D%5Bprice%5D=p_1", "line_items%5B0%5D%5Bquantity%5D=1", "meta%5Ba%5D=b%20c"]);
  });
  it("accepts a valid webhook signature and rejects tampering or old events", () => {
    const secret = "whsec_test", body = '{"id":"evt_1"}', t = 1_800_000_000;
    const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
    expect(verifyWebhook(body, `t=${t},v1=${sig}`, secret, t)).toBe(true);
    expect(verifyWebhook(body + " ", `t=${t},v1=${sig}`, secret, t)).toBe(false);
    expect(verifyWebhook(body, `t=${t},v1=${sig}`, secret, t + 301)).toBe(false);
    expect(verifyWebhook(body, null, secret, t)).toBe(false);
  });
});

import { PLANS } from "@/lib/plans";
import { AI_MONTHLY_LIMITS } from "@/lib/ai/limits";
describe("plans", () => {
  it("advertise the same AI limits that are enforced", () => {
    for (const p of PLANS) expect(p.features[0].replace(/,/g, "")).toContain(String(AI_MONTHLY_LIMITS[p.id]));
  });
});
