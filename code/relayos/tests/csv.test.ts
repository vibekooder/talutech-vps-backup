import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
describe("toCsv", () => {
  it("quotes commas, quotes and newlines", () => {
    expect(toCsv([{ a: 'x,"y"', b: "1\n2" }], ["a", "b"])).toBe('﻿a,b\r\n"x,""y""","1\n2"\r\n');
  });
  it("neutralises spreadsheet formulas", () => {
    expect(toCsv([{ a: "=HYPERLINK(1)", b: "-5" }], ["a", "b"])).toContain("'=HYPERLINK(1),'-5");
  });
  it("joins arrays and blanks nulls", () => {
    expect(toCsv([{ a: ["x", "y"], b: null }], ["a", "b"])).toContain("x; y,\r\n");
  });
});
