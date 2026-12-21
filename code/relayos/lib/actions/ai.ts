"use server";
import { revalidatePath } from "next/cache";
import { getAppContext } from "@/lib/workspace";
import { rateLimit } from "@/lib/rate-limit";
import { aiLimitFor } from "@/lib/ai/limits";
import { AIError, aiConfigured, structured } from "@/lib/ai/openai";
import { loadKnowledge } from "@/lib/ai/context";
import { draftUserPrompt, qualifyUserPrompt, retrievalQuery, summaryUserPrompt, systemPrompt, type ThreadMessage } from "@/lib/ai/prompts";
import { draftJsonSchema, draftSchema, qualifyJsonSchema, qualifySchema, summaryJsonSchema, summarySchema, type Draft } from "@/lib/ai/schemas";
import { uuidSchema } from "@/lib/validation";
import { loadAvailability } from "@/lib/booking/data";

export type AIState = { error?: string; ok?: boolean } | undefined;
export type DraftResult = { error: string } | { draft: Draft; sources: { id: string; title: string }[] };
type Feature = "draft_reply" | "summarize" | "qualify_lead";

async function guard() {
  const ctx = await getAppContext();
  if (ctx.current.role === "viewer") throw new AIError("Viewers cannot use AI actions.");
  if (!aiConfigured()) throw new AIError("AI is not configured. Add OPENAI_API_KEY to the server environment.");
  if (!rateLimit(`ai:${ctx.user.id}`, 10, 60_000)) throw new AIError("Too many AI requests. Wait a minute and try again.");
  const { data: used } = await ctx.supabase.rpc("ai_usage_this_month", { ws: ctx.current.id });
  const limit = aiLimitFor(ctx.current.plan);
  if ((used ?? 0) >= limit) throw new AIError(`Your workspace has used all ${limit} AI actions for this month. Upgrade your plan or wait until next month.`);
  const { data: ws } = await ctx.supabase.from("workspaces").select("ai_instructions").eq("id", ctx.current.id).single();
  return { ...ctx, system: systemPrompt(ctx.current.name, ws?.ai_instructions ?? "") };
}
type Ctx = Awaited<ReturnType<typeof guard>>;
async function record(ctx: Ctx, feature: Feature, model: string, usage: { input: number; output: number }, entityId: string) {
  await ctx.supabase.from("usage_records").insert({ workspace_id: ctx.current.id, user_id: ctx.user.id, feature, model, input_tokens: usage.input, output_tokens: usage.output, entity_id: entityId });
}
async function loadThread(ctx: Ctx, conversationId: string) {
  const { data: conv } = await ctx.supabase.from("conversations").select("id,customer_id,lead_id").eq("id", conversationId).eq("workspace_id", ctx.current.id).maybeSingle();
  if (!conv) throw new AIError("Conversation not found.");
  const [{ data: msgs }, cust] = await Promise.all([
    ctx.supabase.from("messages").select("kind,body,created_at").eq("conversation_id", conv.id).order("created_at"),
    conv.customer_id ? ctx.supabase.from("customers").select("name").eq("id", conv.customer_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return { conv, messages: (msgs ?? []) as ThreadMessage[], customerName: cust.data?.name ?? null };
}
const fail = (e: unknown) => ({ error: e instanceof AIError ? e.message : "Something went wrong. Try again." });

export async function generateDraft(conversationId: string): Promise<DraftResult> {
  try {
    const id = uuidSchema.parse(conversationId); const ctx = await guard();
    const { messages, customerName } = await loadThread(ctx, id);
    if (!messages.some((m) => m.kind === "inbound")) return { error: "There is no customer message to reply to yet." };
    const knowledge = await loadKnowledge(ctx.supabase, ctx.current.id, retrievalQuery(messages));
    const availability = await loadAvailability(ctx.supabase, ctx.current.id, id);
    const { data, usage, model } = await structured({ name: "reply_draft", jsonSchema: draftJsonSchema, schema: draftSchema, system: ctx.system, user: draftUserPrompt(knowledge, messages, customerName, availability) });
    await record(ctx, "draft_reply", model, usage, id);
    await ctx.supabase.from("conversations").update({ ai_category: data.category }).eq("id", id).eq("workspace_id", ctx.current.id);
    const known = new Map(knowledge.map((k) => [k.source_id, k.title]));
    const sources = [...new Set(data.used_source_ids)].filter((s) => known.has(s)).map((s) => ({ id: s, title: known.get(s)! }));
    revalidatePath("/dashboard");
    return { draft: data, sources };
  } catch (e) { return fail(e); }
}
export async function summarizeConversation(_: AIState, fd: FormData): Promise<AIState> {
  try {
    const id = uuidSchema.parse(fd.get("id")); const ctx = await guard();
    const { messages, customerName } = await loadThread(ctx, id);
    if (messages.length === 0) return { error: "Nothing to summarize yet." };
    const { data, usage, model } = await structured({ name: "conversation_summary", jsonSchema: summaryJsonSchema, schema: summarySchema, system: ctx.system, user: summaryUserPrompt(messages, customerName), maxOutputTokens: 700 });
    await record(ctx, "summarize", model, usage, id);
    const { error } = await ctx.supabase.from("conversations").update({ ai_summary: `${data.summary}\n\nCustomer wants: ${data.customer_intent}`, ai_category: data.category, ai_next_action: data.suggested_next_action, ai_updated_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", ctx.current.id);
    if (error) return { error: "Could not save the summary." };
    revalidatePath(`/inbox/${id}`); revalidatePath("/dashboard"); return { ok: true };
  } catch (e) { return fail(e); }
}
export async function qualifyLead(_: AIState, fd: FormData): Promise<AIState> {
  try {
    const id = uuidSchema.parse(fd.get("id")); const ctx = await guard();
    const { data: lead } = await ctx.supabase.from("leads").select("id,title,status,source,value_cents,tags,customer_id").eq("id", id).eq("workspace_id", ctx.current.id).maybeSingle();
    if (!lead) return { error: "Lead not found." };
    const [{ data: notes }, { data: convs }, cust] = await Promise.all([
      ctx.supabase.from("lead_notes").select("body").eq("lead_id", id).order("created_at", { ascending: false }).limit(10),
      ctx.supabase.from("conversations").select("id").eq("lead_id", id).order("last_message_at", { ascending: false }).limit(1),
      lead.customer_id ? ctx.supabase.from("customers").select("name").eq("id", lead.customer_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const messages = convs?.[0] ? ((await ctx.supabase.from("messages").select("kind,body,created_at").eq("conversation_id", convs[0].id).order("created_at")).data ?? []) as ThreadMessage[] : [];
    const knowledge = await loadKnowledge(ctx.supabase, ctx.current.id, retrievalQuery(messages, lead.title));
    const { data, usage, model } = await structured({ name: "lead_qualification", jsonSchema: qualifyJsonSchema, schema: qualifySchema, system: ctx.system,
      user: qualifyUserPrompt(knowledge, { title: lead.title, status: lead.status, source: lead.source, value: lead.value_cents != null ? lead.value_cents / 100 : null, tags: lead.tags }, (notes ?? []).map((n) => n.body), messages, cust.data?.name), maxOutputTokens: 700 });
    await record(ctx, "qualify_lead", model, usage, id);
    const { error } = await ctx.supabase.from("leads").update({ ai_score: data.score, ai_fit: data.fit, ai_reasoning: data.reasoning, ai_next_action: data.next_action, ai_suggested_status: data.suggested_status, ai_updated_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", ctx.current.id);
    if (error) return { error: "Could not save the qualification." };
    revalidatePath(`/leads/${id}`); revalidatePath("/dashboard"); return { ok: true };
  } catch (e) { return fail(e); }
}
