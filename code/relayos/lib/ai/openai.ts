import "server-only";
import OpenAI from "openai";
import type { z } from "zod";

export class AIError extends Error {}
export const aiModel = () => process.env.OPENAI_MODEL || "gpt-6-luna";
export const aiConfigured = () => Boolean(process.env.OPENAI_API_KEY);

type ResponsesClient = { responses: { create: (args: never) => Promise<{ output_text?: string; usage?: { input_tokens?: number; output_tokens?: number } | null }> } };
let client: ResponsesClient | null = null;
function getClient(): ResponsesClient {
  if (!process.env.OPENAI_API_KEY) throw new AIError("AI is not configured. Add OPENAI_API_KEY to the server environment.");
  client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 2 }) as unknown as ResponsesClient;
  return client;
}

/** Calls the model with a strict JSON schema and validates the result with Zod. */
export async function structured<T extends z.ZodTypeAny>(opts: { name: string; jsonSchema: object; schema: T; system: string; user: string; maxOutputTokens?: number }, injected?: ResponsesClient): Promise<{ data: z.infer<T>; usage: { input: number; output: number }; model: string }> {
  const c = injected ?? getClient(); const model = aiModel();
  let res;
  try {
    res = await c.responses.create({
      model, max_output_tokens: opts.maxOutputTokens ?? 1500,
      input: [{ role: "system", content: opts.system }, { role: "user", content: opts.user }],
      text: { format: { type: "json_schema", name: opts.name, schema: opts.jsonSchema, strict: true } },
    } as never);
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 401) throw new AIError("The OpenAI API key was rejected. Check OPENAI_API_KEY.");
    if (status === 429) throw new AIError("The AI provider is busy or the account quota is used up. Try again shortly.");
    throw new AIError("The AI request failed. Try again.");
  }
  let parsed: unknown;
  try { parsed = JSON.parse(res.output_text ?? ""); } catch { throw new AIError("The AI returned an unreadable answer. Try again."); }
  const r = opts.schema.safeParse(parsed);
  if (!r.success) throw new AIError("The AI returned an incomplete answer. Try again.");
  return { data: r.data, usage: { input: res.usage?.input_tokens ?? 0, output: res.usage?.output_tokens ?? 0 }, model };
}
