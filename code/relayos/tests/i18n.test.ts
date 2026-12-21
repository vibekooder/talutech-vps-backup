import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/i18n/et", () => ({ et: { "Save": "Salvesta", "{email} is already in this workspace.": "{email} on juba selles tööruumis.", "{what} saved.": "{what} salvestatud.", "Agents": "Agendid", "{n} open": "{n} avatud" } }));
import { makeT } from "@/lib/i18n";
describe("i18n", () => {
  const et = makeT("et"), en = makeT("en");
  it("translates exact keys and falls back to English", () => {
    expect(et("Save")).toBe("Salvesta"); expect(et("Unknown text")).toBe("Unknown text"); expect(en("Save")).toBe("Save");
  });
  it("fills variables", () => { expect(et("{n} open", { n: 3 })).toBe("3 avatud"); expect(en("{n} open", { n: 3 })).toBe("3 open"); });
  it("translates finished server sentences through patterns, including known values", () => {
    expect(et("mari@x.ee is already in this workspace.")).toBe("mari@x.ee on juba selles tööruumis.");
    expect(et("Agents saved.")).toBe("Agendid salvestatud.");
  });
});
