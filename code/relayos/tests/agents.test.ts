import { describe, expect, it } from "vitest";
import { anyAgentOn, decideActions, DEFAULT_AGENT_SETTINGS, type RuleInput } from "@/lib/agents/rules";
import { triageUserPrompt } from "@/lib/ai/prompts";
import { triageSchema } from "@/lib/ai/schemas";

const now = new Date("2026-12-21T08:00:00Z");
const base = (o: Partial<RuleInput> = {}): RuleInput => ({ settings: { ...DEFAULT_AGENT_SETTINGS, triage_enabled: true, draft_enabled: true }, triage: { category: "question", urgency: "normal" },
  score: null, leadWasScored: false, conversationAssigned: false, hasUrgentTask: false, hasOutbound: false, title: "Mootorituli põleb", now, ...o });
const types = (i: RuleInput) => decideActions(i).map((a) => a.type);

describe("automation rules", () => {
  it("closes spam and does nothing else", () => {
    expect(types(base({ triage: { category: "spam", urgency: "high" }, settings: { ...base().settings, assign_new_to: "u1" } }))).toEqual(["close_spam"]);
  });
  it("keeps spam open when the rule is off, but never drafts for it", () => {
    expect(types(base({ triage: { category: "spam", urgency: "low" }, settings: { ...base().settings, spam_auto_close: false } }))).toEqual([]);
  });
  it("creates one urgent task with the configured due time", () => {
    const a = decideActions(base({ triage: { category: "support", urgency: "high" } })).find((x) => x.type === "urgent");
    expect(a && "dueAt" in a && a.dueAt.toISOString()).toBe("2026-12-21T10:00:00.000Z");
    expect(types(base({ triage: { category: "support", urgency: "high" }, hasUrgentTask: true }))).not.toContain("urgent");
  });
  it("follows up hot leads only on the first score", () => {
    expect(types(base({ score: 85 }))).toContain("hot_lead_task");
    expect(types(base({ score: 85, leadWasScored: true }))).not.toContain("hot_lead_task");
    expect(types(base({ score: 40 }))).not.toContain("hot_lead_task");
  });
  it("assigns only unassigned conversations", () => {
    const s = { ...base().settings, assign_new_to: "u1" };
    expect(types(base({ settings: s }))).toContain("assign");
    expect(types(base({ settings: s, conversationAssigned: true }))).not.toContain("assign");
  });
  it("knows when agents are off", () => {
    expect(anyAgentOn(DEFAULT_AGENT_SETTINGS)).toBe(false);
    expect(anyAgentOn({ ...DEFAULT_AGENT_SETTINGS, draft_enabled: true })).toBe(true);
  });
  it("triage prompt and schema", () => {
    expect(triageUserPrompt([{ kind: "inbound", body: "Auto ei käivitu", created_at: "x" }] as never, "Mari")).toContain('"high" only if');
    expect(triageSchema.safeParse({ summary: "s", category: "support", customer_intent: "i", suggested_next_action: "n", urgency: "high" }).success).toBe(true);
    expect(triageSchema.safeParse({ summary: "s", category: "support", customer_intent: "i", suggested_next_action: "n", urgency: "panic" }).success).toBe(false);
  });
});
