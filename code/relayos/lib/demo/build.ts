import { randomUUID } from "node:crypto";
import { DEFAULT_SETTINGS, fmtSlot, freeSlots, zonedParts, zonedTimeToUtc } from "@/lib/booking/slots";
import { APPOINTMENTS, CONVERSATIONS, CUSTOMERS, LEADS, TASKS } from "./data";

const TZ = DEFAULT_SETTINGS.timezone;
const H = 3_600_000;
// Estonian fixed-date public holidays (the shop is closed); movable feasts are left out of the demo
const HOLIDAYS = new Set(["01-01", "02-24", "05-01", "06-23", "06-24", "08-20", "12-24", "12-25", "12-26"]);

/** The `n`-th weekday (Mon–Fri) after today in Tallinn (n < 0: before), at h:00 local time. */
export function businessDay(now: Date, n: number, h: number, tz = TZ): Date {
  const p = zonedParts(now, tz);
  let t = Date.UTC(p.y, p.m - 1, p.d); let left = Math.abs(n); const step = n < 0 ? -1 : 1;
  while (left > 0) { t += step * 24 * H; const x = new Date(t); if (x.getUTCDay() !== 0 && x.getUTCDay() !== 6 && !HOLIDAYS.has(x.toISOString().slice(5, 10))) left--; }
  const d = new Date(t);
  return zonedTimeToUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), h, 0, tz);
}

/** All rows for the demo workspace, with fresh ids and timestamps relative to `now`. Pure: no database access. */
export function buildDemo(ws: string, uid: string, now = new Date()) {
  const iso = (ms: number) => new Date(ms).toISOString();
  const custId = Object.fromEntries(CUSTOMERS.map((c) => [c.key, randomUUID()]));
  const leadId = Object.fromEntries(LEADS.map((l) => [l.key, randomUUID()]));
  const leadAge = Object.fromEntries(LEADS.map((l) => [l.key, l.daysAgo]));

  const customers = CUSTOMERS.map((c) => {
    const first = Math.max(0, ...LEADS.filter((l) => l.customer === c.key).map((l) => l.daysAgo));
    return { id: custId[c.key], workspace_id: ws, name: c.name, email: c.email, phone: c.phone ?? null, company: c.company ?? null, created_by: uid, created_at: iso(now.getTime() - first * 24 * H - H) };
  });
  const leads = LEADS.map((l) => ({
    id: leadId[l.key], workspace_id: ws, customer_id: custId[l.customer], title: l.title, status: l.status, priority: l.priority, source: l.source,
    value_cents: l.value, tags: l.tags ?? [], created_by: uid, assigned_to: uid, created_at: iso(now.getTime() - l.daysAgo * 24 * H - H),
    ...(l.ai ? { ai_score: l.ai.score, ai_fit: l.ai.fit, ai_reasoning: l.ai.reasoning, ai_next_action: l.ai.next, ai_updated_at: iso(now.getTime() - l.daysAgo * 24 * H) } : {}),
  }));

  const appointments = APPOINTMENTS.map((a) => {
    const start = businessDay(now, a.dayOffset, a.hour);
    return { id: randomUUID(), workspace_id: ws, title: a.title, notes: a.notes ?? null, customer_id: a.customer ? custId[a.customer] : null, lead_id: a.lead ? leadId[a.lead] : null,
      starts_at: start.toISOString(), ends_at: new Date(start.getTime() + a.minutes * 60_000).toISOString(), status: a.status ?? "booked", source: a.source ?? "manual", created_by: uid };
  });
  // Times offered in the AI drafts are real free slots, so they match the calendar
  const busy = appointments.filter((a) => a.status === "booked").map((a) => ({ start: new Date(a.starts_at), end: new Date(a.ends_at) }));
  const free = freeSlots(DEFAULT_SETTINGS, busy, now, 60); const s0 = free[0]?.start.getTime() ?? now.getTime();
  const pick = (gapH: number) => free.find((s) => s.start.getTime() - s0 >= gapH * H) ?? free[0];
  const slots = [free[0], pick(3), pick(20)];
  const slotText = (i: number) => (slots[i] ? fmtSlot(slots[i].start, TZ) : "");

  const conversations: Record<string, unknown>[] = []; const messages: Record<string, unknown>[] = [];
  let n = 0;
  for (const c of CONVERSATIONS) {
    const id = randomUUID(); const first = Math.max(...c.messages.map((m) => m.hoursAgo)); const last = Math.min(...c.messages.map((m) => m.hoursAgo));
    conversations.push({ id, workspace_id: ws, customer_id: custId[c.customer], lead_id: c.lead ? leadId[c.lead] : null, subject: c.subject, channel: c.channel, status: c.status,
      assigned_to: uid, created_at: iso(now.getTime() - first * H), last_message_at: iso(now.getTime() - last * H) });
    for (const m of c.messages) {
      n++;
      messages.push({ id: randomUUID(), workspace_id: ws, conversation_id: id, kind: m.from === "customer" ? "inbound" : m.from === "team" ? "outbound" : "internal", body: m.body,
        author_id: m.from === "customer" ? null : uid, created_at: iso(now.getTime() - m.hoursAgo * H),
        email_message_id: c.channel === "email" && m.from !== "note" ? `<demo-${n}-${id}@example.com>` : null });
    }
  }
  // AI fields are written after the messages, because inserting an inbound message re-queues the conversation for the agents
  const conversationAi = CONVERSATIONS.map((c, i) => ({
    id: conversations[i].id as string,
    patch: {
      agent_status: "done", agent_error: null, ai_urgency: c.urgency ?? null,
      ...(c.summary ? { ai_summary: c.summary.text, ai_category: c.summary.category, ai_next_action: c.summary.next, ai_updated_at: conversations[i].last_message_at } : {}),
      ...(c.draft ? { ai_draft: c.draft.reply.replace("{slot1}", slotText(0)).replace("{slot2}", slotText(1)).replace("{slot3}", slotText(2)),
        ai_draft_meta: { category: c.draft.category, confidence: c.draft.confidence, missing_information: c.draft.missing, sources: [] }, ai_draft_at: conversations[i].last_message_at } : {}),
    },
  }));

  const tasks = TASKS.map((t) => ({
    id: randomUUID(), workspace_id: ws, title: t.title, description: t.description ?? null, status: t.done ? "done" : "open", lead_id: t.lead ? leadId[t.lead] : null,
    due_at: t.dueInHours === null ? null : iso(now.getTime() + t.dueInHours * H), assigned_to: uid, created_by: uid,
    completed_at: t.done ? iso(now.getTime() - 24 * H) : null, created_at: iso(now.getTime() - (t.lead ? leadAge[t.lead] : 1) * 24 * H),
  }));
  return { customers, leads, conversations, messages, conversationAi, tasks, appointments };
}
