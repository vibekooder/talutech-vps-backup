import { describe, expect, it } from "vitest";
import { makeSlug, slugify } from "../lib/slug";
describe("slugify", () => {
  it("normalises names", () => { expect(slugify("  Mäe & Poeg Autotöökoda OÜ! ")).toBe("mae-poeg-autotookoda-ou"); });
  it("falls back for empty or symbol-only input", () => { expect(slugify("!!!")).toBe("workspace"); });
  it("makeSlug matches the database constraint", () => {
    for (const n of ["Acme", "A", "Ünïcode Co", "x".repeat(200)]) expect(makeSlug(n)).toMatch(/^[a-z0-9][a-z0-9-]{2,47}$/);
  });
});
