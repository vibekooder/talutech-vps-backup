// Pure automation rules (no I/O), covered by tests/agents.test.ts. The worker applies the actions this returns.

export type AgentSettings = {
  triage_enabled: boolean; qualify_enabled: boolean; draft_enabled: boolean;
  spam_auto_close: boolean; urgent_task: boolean; urgent_task_hours: number; assign_new_to: string | null; hot_lead_task: boolean; hot_lead_score: number;
};
export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  triage_enabled: false, qualify_enabled: false, draft_enabled: false,
  spam_auto_close: true, urgent_task: true, urgent_task_hours: 2, assign_new_to: null, hot_lead_task: true, hot_lead_score: 70,
};
export const anyAgentOn = (s: AgentSettings) => s.triage_enabled || s.qualify_enabled || s.draft_enabled || Boolean(s.assign_new_to);

export type RuleInput = {
  settings: AgentSettings;
  triage?: { category: string; urgency: "low" | "normal" | "high" } | null;
  score?: number | null;              // new lead score from this run
  leadWasScored: boolean;             // the lead had a score before this run (follow-up task only on the first score)
  conversationAssigned: boolean;
  hasUrgentTask: boolean;             // an urgent task already exists for this conversation
  hasOutbound: boolean;               // the team already replied in this conversation
  title: string;
  now: Date;
};
export type RuleAction =
  | { type: "close_spam" }
  | { type: "assign"; userId: string }
  | { type: "urgent"; dueAt: Date; title: string }
  | { type: "hot_lead_task"; dueAt: Date; title: string }
  | { type: "draft" };

export function decideActions(i: RuleInput): RuleAction[] {
  const s = i.settings; const out: RuleAction[] = [];
  const spam = i.triage?.category === "spam";
  if (spam && s.spam_auto_close) return [{ type: "close_spam" }]; // nothing else happens for junk
  if (s.assign_new_to && !i.conversationAssigned) out.push({ type: "assign", userId: s.assign_new_to });
  if (s.urgent_task && i.triage?.urgency === "high" && !i.hasUrgentTask)
    out.push({ type: "urgent", dueAt: new Date(i.now.getTime() + s.urgent_task_hours * 3600_000), title: `Urgent: reply to "${i.title}"`.slice(0, 200) });
  if (s.hot_lead_task && typeof i.score === "number" && i.score >= s.hot_lead_score && !i.leadWasScored)
    out.push({ type: "hot_lead_task", dueAt: new Date(i.now.getTime() + 24 * 3600_000), title: `Follow up hot lead (score ${i.score}): ${i.title}`.slice(0, 200) });
  if (s.draft_enabled && !spam) out.push({ type: "draft" });
  return out;
}
