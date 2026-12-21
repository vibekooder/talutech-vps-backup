import { z } from "zod";
import { LEAD_STATUSES } from "@/lib/constants";

export const CATEGORIES = ["question", "quote_request", "booking", "complaint", "support", "spam", "other"] as const;

export const draftSchema = z.object({
  reply: z.string().max(6000),
  category: z.enum(CATEGORIES),
  confidence: z.enum(["low", "medium", "high"]),
  missing_information: z.array(z.string().max(300)).max(10),
  used_source_ids: z.array(z.string()).max(20),
});
export const summarySchema = z.object({
  summary: z.string().max(2000),
  category: z.enum(CATEGORIES),
  customer_intent: z.string().max(500),
  suggested_next_action: z.string().max(500),
});
export const qualifySchema = z.object({
  score: z.number().int().min(0).max(100),
  fit: z.enum(["hot", "warm", "cold"]),
  suggested_status: z.enum(LEAD_STATUSES),
  reasoning: z.string().max(2000),
  next_action: z.string().max(500),
});
export const triageSchema = summarySchema.extend({ urgency: z.enum(["low", "normal", "high"]) });
export type Triage = z.infer<typeof triageSchema>;
export type Draft = z.infer<typeof draftSchema>;
export type Summary = z.infer<typeof summarySchema>;
export type Qualification = z.infer<typeof qualifySchema>;

// JSON Schemas for OpenAI Structured Outputs (strict mode: every property required, no extras)
const str = { type: "string" } as const;
const strArr = { type: "array", items: str } as const;
const obj = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, properties, required: Object.keys(properties) });
export const draftJsonSchema = obj({ reply: str, category: { type: "string", enum: CATEGORIES }, confidence: { type: "string", enum: ["low", "medium", "high"] }, missing_information: strArr, used_source_ids: strArr });
export const summaryJsonSchema = obj({ summary: str, category: { type: "string", enum: CATEGORIES }, customer_intent: str, suggested_next_action: str });
export const qualifyJsonSchema = obj({ score: { type: "integer" }, fit: { type: "string", enum: ["hot", "warm", "cold"] }, suggested_status: { type: "string", enum: LEAD_STATUSES }, reasoning: str, next_action: str });
export const triageJsonSchema = obj({ summary: str, category: { type: "string", enum: CATEGORIES }, customer_intent: str, suggested_next_action: str, urgency: { type: "string", enum: ["low", "normal", "high"] } });
