import { describe, expect, it } from "vitest";
import { buildDemo, businessDay } from "@/lib/demo/build";
import { CUSTOMERS } from "@/lib/demo/data";
import { zonedParts } from "@/lib/booking/slots";

const now = new Date("2026-12-19T12:00:00Z"); // a Saturday
const d = buildDemo("ws", "user", now);

describe("demo workspace", () => {
  it("uses only made-up example.com addresses", () => {
    for (const c of CUSTOMERS) expect(c.email.endsWith("@example.com")).toBe(true);
  });
  it("puts appointments on weekdays within opening hours, without overlap", () => {
    for (const a of d.appointments) {
      const p = zonedParts(new Date(a.starts_at), "Europe/Tallinn");
      expect(p.weekday).toBeLessThan(6); expect(p.h).toBeGreaterThanOrEqual(9);
      expect(zonedParts(new Date(a.ends_at), "Europe/Tallinn").h * 60 + zonedParts(new Date(a.ends_at), "Europe/Tallinn").min).toBeLessThanOrEqual(17 * 60);
    }
    const booked = d.appointments.filter((a) => a.status === "booked").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    for (let i = 1; i < booked.length; i++) expect(booked[i].starts_at >= booked[i - 1].ends_at).toBe(true);
    expect(booked.every((a) => new Date(a.starts_at) > now)).toBe(true);
  });
  it("skips weekends both ways", () => {
    expect(zonedParts(businessDay(now, 1, 9), "Europe/Tallinn")).toMatchObject({ weekday: 1, d: 21, h: 9 });
    expect(zonedParts(businessDay(now, -1, 9), "Europe/Tallinn")).toMatchObject({ weekday: 5, d: 18 });
  });
  it("links every row and fills draft times", () => {
    const ids = new Set(d.customers.map((c) => c.id));
    expect(d.leads.every((l) => ids.has(l.customer_id))).toBe(true);
    const convIds = new Set(d.conversations.map((c) => c.id));
    expect(d.messages.every((m) => convIds.has(m.conversation_id as string))).toBe(true);
    const drafts = d.conversationAi.map((c) => (c.patch as { ai_draft?: string }).ai_draft).filter(Boolean) as string[];
    expect(drafts.length).toBe(2);
    for (const t of drafts) { expect(t).not.toContain("{slot"); expect(t).toMatch(/\d{2}:\d{2}/); }
    expect(new Set(d.messages.map((m) => m.email_message_id).filter(Boolean)).size).toBe(d.messages.filter((m) => m.email_message_id).length);
  });
});
