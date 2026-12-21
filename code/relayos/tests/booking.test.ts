import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, freeSlots, isOfferedSlot, normalizeSettings, zonedParts, zonedTimeToUtc, type BookingSettings } from "@/lib/booking/slots";

const TZ = "Europe/Tallinn";
const s = (o: Partial<BookingSettings> = {}): BookingSettings => ({ ...DEFAULT_SETTINGS, min_notice_minutes: 0, max_days_ahead: 7, ...o });

describe("time zones", () => {
  it("converts wall time to UTC in winter and summer", () => {
    expect(zonedTimeToUtc(2026, 12, 21, 9, 0, TZ).toISOString()).toBe("2026-12-21T07:00:00.000Z"); // UTC+2
    expect(zonedTimeToUtc(2026, 7, 1, 9, 0, TZ).toISOString()).toBe("2026-07-01T06:00:00.000Z");   // UTC+3
  });
  it("handles the DST change day", () => {
    expect(zonedTimeToUtc(2027, 3, 28, 10, 0, TZ).toISOString()).toBe("2027-03-28T07:00:00.000Z");
    expect(zonedParts(new Date("2027-03-28T07:00:00Z"), TZ).h).toBe(10);
  });
});

describe("free slots", () => {
  const monday8am = new Date("2026-12-21T06:00:00Z"); // Mon 08:00 Tallinn
  it("offers hourly slots within opening hours, weekdays only", () => {
    const slots = freeSlots(s({ max_days_ahead: 6 }), [], monday8am);
    expect(slots[0].start.toISOString()).toBe("2026-12-21T07:00:00.000Z"); // 09:00
    expect(slots.filter((x) => zonedParts(x.start, TZ).d === 21)).toHaveLength(8); // 9..16
    expect(slots.some((x) => [6, 7].includes(zonedParts(x.start, TZ).weekday))).toBe(false);
    expect(slots).toHaveLength(40);
  });
  it("respects notice and busy intervals", () => {
    const busy = [{ start: new Date("2026-12-21T09:30:00Z"), end: new Date("2026-12-21T10:30:00Z") }]; // 11:30-12:30 local
    const slots = freeSlots(s({ min_notice_minutes: 120, max_days_ahead: 0 }), busy, monday8am);
    const hours = slots.map((x) => zonedParts(x.start, TZ).h);
    expect(hours).toEqual([10, 13, 14, 15, 16]); // 9 too soon, 11 and 12 overlap
  });
  it("validates offered slots exactly", () => {
    expect(isOfferedSlot(s(), [], monday8am, new Date("2026-12-21T07:00:00Z"))).toBe(true);
    expect(isOfferedSlot(s(), [], monday8am, new Date("2026-12-21T07:15:00Z"))).toBe(false);
    expect(isOfferedSlot(s(), [], monday8am, new Date("2026-12-26T07:00:00Z"))).toBe(false); // Saturday
  });
  it("normalizes bad stored settings", () => {
    const n = normalizeSettings({ timezone: "Nowhere/City", hours: { "1": ["18:00", "09:00"], "2": ["08:00", "12:00"] } as never });
    expect(n.timezone).toBe(TZ); expect(n.hours["1"]).toBeUndefined(); expect(n.hours["2"]).toEqual(["08:00", "12:00"]);
  });
});

import { availabilityBlock, draftUserPrompt } from "@/lib/ai/prompts";
describe("AI availability", () => {
  it("lists only the given free times and forbids others", () => {
    const b = availabilityBlock({ freeTimes: ["Mon 21 Dec, 09:00", "Tue 22 Dec, 13:00"], booked: [], bookingUrl: null });
    expect(b).toContain("Mon 21 Dec, 09:00"); expect(b).toContain("Never offer any other time");
    expect(availabilityBlock(null)).toBe("");
    expect(draftUserPrompt([], [{ kind: "inbound", body: "Kas homme saab?", created_at: "2026-12-20T10:00:00Z" }] as never, "Mari", { freeTimes: [], booked: [], bookingUrl: "https://x/b/k" })).toContain("https://x/b/k");
  });
});
