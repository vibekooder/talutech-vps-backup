import { describe, expect, it } from "vitest";
import { rateLimit } from "../lib/rate-limit";
describe("rateLimit", () => {
  it("blocks after max hits and recovers after the window", () => {
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) expect(rateLimit("k1", 3, 60_000, t + i)).toBe(true);
    expect(rateLimit("k1", 3, 60_000, t + 10)).toBe(false);
    expect(rateLimit("k1", 3, 60_000, t + 61_000)).toBe(true);
  });
  it("tracks keys independently", () => { expect(rateLimit("a", 1, 1000, 5)).toBe(true); expect(rateLimit("b", 1, 1000, 5)).toBe(true); });
});
