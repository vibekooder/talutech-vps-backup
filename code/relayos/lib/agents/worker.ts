import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { AIError, aiConfigured, structured } from "@/lib/ai/openai";
import { aiLimitFor } from "@/lib/ai/limits";
import { loadKnowledge } from "@/lib/ai/context";
import { draftUserPrompt, qualifyUserPrompt, retrievalQuery, systemPrompt, triageUserPrompt, type ThreadMessage } from "@/lib/ai/prompts";
import { draftJsonSchema, draftSchema, qualifyJsonSchema, qualifySchema, triageJsonSchema, triageSchema } from "@/lib/ai/schemas";
import { loadAvailability } from "@/lib/booking/data";
import { anyAgentOn, decideActions, DEFAULT_AGENT_SETTINGS, type AgentSettings } from "./rules";

type Db = ReturnType<typeof createAdminClient>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const q = (db: Db) => db as any; // service-role client without generated types
const PER_RUN = 5;

type Conv = { id: string; workspace_id: string; subject: string; customer_id: string | null; lead_id: string | null; assigned_to: string | null };

/** Processes a few queued conversations. Called every minute by the mail timer route. */
export async function processPendingAgents(): Promise<{ processed: number; skipped: number; errors: number }> {
  const db = q(createAdminClient());
  const { data, error } = await db.from("conversations").select("id,workspace_id,subject,customer_id,lead_id,assigned_to").eq("agent_status", "pending").order("last_message_at").limit(PER_RUN);
  if (error) throw new Error(`could not read the agent queue: ${error.message}`);
  let processed = 0, skipped = 0, errors = 0;
  for (const conv of (data ?? []) as Conv[]) {
    // Claim it, so a parallel run never does the same work twice
    const { data: claimed } = await db.from("conversations").update({ agent_status: "running", agent_run_at: new Date().toISOString() }).eq("id", conv.id).eq("agent_status", "pending").select("id");
    if (!claimed?.length) continue;
    try {
      const r = await runAgents(db, conv);
      await db.from("conversations").update({ agent_status: r, agent_error: null }).eq("id", conv.id).eq("agent_status", "running");
      if (r === "done") processed++; else skipped++;
    } catch (e) {
      errors++;
      const msg = e instanceof AIError ? e.message : e instanceof Error ? e.message : "Unknown error";
      await db.from("conversations").update({ agent_status: "error", agent_error: msg.slice(0, 500) }).eq("id", conv.id);
    }
  }
  // Conversations stuck in "running" (server restarted mid-run) go back to the queue after 10 minutes
  await db.from("conversations").update({ agent_status: "pending" }).eq("agent_status", "running").lt("agent_run_at", new Date(Date.now() - 10 * 60_000).toISOString());
  return { processed, skipped, errors };
}

async function runAgents(db: ReturnType<typeof q>, conv: Conv): Promise<"done" | "skipped"> {
  const ws = conv.workspace_id;
  const { data: row } = await db.from("agent_settings").select("*").eq("workspace_id", ws).maybeSingle();
  const settings: AgentSettings = { ...DEFAULT_AGENT_SETTINGS, ...(row ?? {}) };
  if (!row || !anyAgentOn(settings)) return "skipped";
  const needsAI = settings.triage_enabled || settings.qualify_enabled || settings.draft_enabled;
  if (needsAI && !aiConfigured()) throw new AIError("AI is not configured on this server (OPENAI_API_KEY missing).");

  const [{ data: wsRow }, { data: msgs }, { data: cust }, { data: lead }, { data: tasks }] = await Promise.all([
    db.from("workspaces").select("name,plan,ai_instructions").eq("id", ws).single(),
    db.from("messages").select("kind,body,created_at").eq("conversation_id", conv.id).order("created_at"),
    conv.customer_id ? db.from("customers").select("name").eq("id", conv.customer_id).maybeSingle() : Promise.resolve({ data: null }),
    conv.lead_id ? db.from("leads").select("id,title,status,source,value_cents,tags,ai_score,assigned_to,priority").eq("id", conv.lead_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("tasks").select("title").eq("conversation_id", conv.id).like("title", "Urgent:%").limit(1),
  ]);
  const messages = (msgs ?? []) as ThreadMessage[];
  if (!messages.some((m) => m.kind === "inbound")) return "skipped";
  const name: string | null = cust?.name ?? null;
  const system = systemPrompt(wsRow?.name ?? "the business", wsRow?.ai_instructions ?? "");

  // Each AI call counts against the workspace's monthly limit
  const limit = aiLimitFor(wsRow?.plan ?? "free");
  const budget = async () => { const { data: used } = await db.rpc("ai_usage_this_month", { ws }); if ((used ?? 0) >= limit) throw new AIError(`Monthly AI limit (${limit}) reached. Agents paused until next month.`); };
  const record = (feature: string, model: string, usage: { input: number; output: number }) =>
    db.from("usage_records").insert({ workspace_id: ws, user_id: null, feature, model, input_tokens: usage.input, output_tokens: usage.output, entity_id: conv.id });

  let triage: { category: string; urgency: "low" | "normal" | "high" } | null = null;
  if (settings.triage_enabled || settings.spam_auto_close || settings.urgent_task) {
    if (settings.triage_enabled) {
      await budget();
      const t = await structured({ name: "triage", jsonSchema: triageJsonSchema, schema: triageSchema, system, user: triageUserPrompt(messages, name), maxOutputTokens: 700 });
      await record("summarize", t.model, t.usage);
      triage = { category: t.data.category, urgency: t.data.urgency };
      await db.from("conversations").update({ ai_summary: `${t.data.summary}\n\nCustomer wants: ${t.data.customer_intent}`, ai_category: t.data.category, ai_next_action: t.data.suggested_next_action, ai_urgency: t.data.urgency, ai_updated_at: new Date().toISOString() }).eq("id", conv.id);
    }
  }

  let score: number | null = null;
  const leadWasScored = lead?.ai_score != null;
  if (settings.qualify_enabled && lead && triage?.category !== "spam") {
    await budget();
    const knowledge = await loadKnowledge(db as never, ws, retrievalQuery(messages, lead.title));
    const { data: notes } = await db.from("lead_notes").select("body").eq("lead_id", lead.id).order("created_at").limit(20);
    const r = await structured({ name: "lead_qualification", jsonSchema: qualifyJsonSchema, schema: qualifySchema, system,
      user: qualifyUserPrompt(knowledge, { title: lead.title, status: lead.status, source: lead.source, value: lead.value_cents == null ? null : lead.value_cents / 100, tags: lead.tags ?? [] }, (notes ?? []).map((n: { body: string }) => n.body), messages, name), maxOutputTokens: 900 });
    await record("qualify_lead", r.model, r.usage);
    score = r.data.score;
    await db.from("leads").update({ ai_score: r.data.score, ai_fit: r.data.fit, ai_reasoning: r.data.reasoning, ai_next_action: r.data.next_action, ai_suggested_status: r.data.suggested_status, ai_updated_at: new Date().toISOString() }).eq("id", lead.id);
  }

  const actions = decideActions({ settings, triage, score, leadWasScored, conversationAssigned: Boolean(conv.assigned_to), hasUrgentTask: Boolean(tasks?.length),
    hasOutbound: messages.some((m) => m.kind === "outbound"), title: conv.subject, now: new Date() });
  for (const a of actions) {
    if (a.type === "close_spam") {
      await db.from("conversations").update({ status: "closed" }).eq("id", conv.id);
      if (lead && ["new", "contacted"].includes(lead.status)) await db.from("leads").update({ status: "lost" }).eq("id", lead.id);
    } else if (a.type === "assign") {
      await db.from("conversations").update({ assigned_to: a.userId }).eq("id", conv.id);
      if (lead && !lead.assigned_to) await db.from("leads").update({ assigned_to: a.userId }).eq("id", lead.id);
    } else if (a.type === "urgent") {
      await db.from("tasks").insert({ workspace_id: ws, title: a.title, due_at: a.dueAt.toISOString(), assigned_to: conv.assigned_to ?? settings.assign_new_to, lead_id: lead?.id ?? null, conversation_id: conv.id, created_by: null });
      if (lead) await db.from("leads").update({ priority: "high" }).eq("id", lead.id);
    } else if (a.type === "hot_lead_task" && lead) {
      await db.from("tasks").insert({ workspace_id: ws, title: a.title, due_at: a.dueAt.toISOString(), assigned_to: lead.assigned_to ?? settings.assign_new_to, lead_id: lead.id, conversation_id: conv.id, created_by: null });
    } else if (a.type === "draft") {
      await budget();
      const knowledge = await loadKnowledge(db as never, ws, retrievalQuery(messages));
      const availability = await loadAvailability(db, ws, conv.id);
      const d = await structured({ name: "reply_draft", jsonSchema: draftJsonSchema, schema: draftSchema, system, user: draftUserPrompt(knowledge, messages, name, availability) });
      await record("draft_reply", d.model, d.usage);
      const known = new Map(knowledge.map((k) => [k.source_id, k.title]));
      const sources = [...new Set(d.data.used_source_ids)].filter((s) => known.has(s)).map((s) => ({ id: s, title: known.get(s)! }));
      await db.from("conversations").update({ ai_draft: d.data.reply.slice(0, 6000), ai_category: triage?.category ?? d.data.category, ai_draft_at: new Date().toISOString(),
        ai_draft_meta: { category: d.data.category, confidence: d.data.confidence, missing_information: d.data.missing_information, sources } }).eq("id", conv.id);
    }
  }
  return "done";
}
