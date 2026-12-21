import { z } from "zod";
export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address.");
export const passwordSchema = z.string().min(10, "Use at least 10 characters.").max(72, "Use at most 72 characters.");
export const signUpSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your name.").max(80),
  email: emailSchema,
  password: passwordSchema,
});
export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1, "Enter your password.") });
export const workspaceSchema = z.object({ name: z.string().trim().min(2, "Use at least 2 characters.").max(80, "Use at most 80 characters.") });
export const uuidSchema = z.string().uuid();
export function firstError(e: z.ZodError): string { return e.issues[0]?.message ?? "Check the form and try again."; }

import { CONVERSATION_STATUSES, LEAD_PRIORITIES, LEAD_STATUSES } from "./constants";
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const opt = <T extends z.ZodTypeAny>(s: T) => z.preprocess(blank, s.optional());
const tagsField = z.preprocess((v) => (typeof v === "string" ? v.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean) : []),
  z.array(z.string().max(30)).max(20));
export const newLeadSchema = z.object({
  title: z.string().trim().min(1, "Enter a lead title.").max(200),
  name: opt(z.string().trim().max(120)), email: opt(emailSchema), phone: opt(z.string().trim().max(40)),
  source: z.preprocess(blank, z.string().trim().max(40).default("manual")),
  priority: z.enum(LEAD_PRIORITIES).default("medium"), tags: tagsField,
});
export const updateLeadSchema = z.object({
  id: uuidSchema, title: z.string().trim().min(1, "Enter a lead title.").max(200),
  status: z.enum(LEAD_STATUSES), priority: z.enum(LEAD_PRIORITIES),
  assignedTo: z.preprocess((v) => (v === "" ? null : v), uuidSchema.nullable()),
  value: z.preprocess(blank, z.coerce.number().min(0).max(1e9).optional()), tags: tagsField,
});
export const noteSchema = z.object({ leadId: uuidSchema, body: z.string().trim().min(1, "Write a note first.").max(5000) });
export const messageSchema = z.object({ conversationId: uuidSchema, kind: z.enum(["outbound", "internal"]), body: z.string().trim().min(1, "Write a message first.").max(10000) });
export const conversationUpdateSchema = z.object({ id: uuidSchema, status: z.enum(CONVERSATION_STATUSES), assignedTo: z.preprocess((v) => (v === "" ? null : v), uuidSchema.nullable()) });
export const taskSchema = z.object({
  title: z.string().trim().min(1, "Enter a task title.").max(200), due: opt(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  assignedTo: opt(uuidSchema), leadId: opt(uuidSchema), conversationId: opt(uuidSchema),
});
export const intakeSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(120), email: emailSchema.max(254),
  phone: z.preprocess(blank, z.string().trim().max(40).optional()),
  message: z.string().trim().min(1, "Write a message.").max(5000), website: z.string().optional(),
});
export function must<T extends z.ZodTypeAny>(schema: T, data: unknown): z.output<T> {
  const r = schema.safeParse(data); if (!r.success) throw new Error(firstError(r.error)); return r.data;
}

import { KNOWLEDGE_KINDS } from "./constants";
export { KNOWLEDGE_KINDS };
export const knowledgeSchema = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(200),
  kind: z.enum(KNOWLEDGE_KINDS),
  content: z.string().trim().min(1, "Add some content.").max(50000, "Keep each entry under 50,000 characters. Split long documents into several entries."),
});
export const instructionsSchema = z.object({ instructions: z.string().trim().max(4000, "Keep instructions under 4,000 characters.") });
const port = (allowed: number[]) => z.coerce.number().int().refine((p) => allowed.includes(p), `Port must be one of ${allowed.join(", ")}.`);
const host = z.string().trim().toLowerCase().min(1, "Enter the server name.").max(253);
export const mailAccountSchema = z.object({
  emailAddress: emailSchema,
  displayName: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().max(120).optional()),
  imapHost: host, imapPort: port([993, 143]),
  smtpHost: host, smtpPort: port([465, 587]),
  username: z.string().trim().min(1, "Enter the login (usually the full email address).").max(254),
  password: z.string().max(500).optional(),
});
export const emailReplySchema = z.object({ conversationId: uuidSchema, body: z.string().trim().min(1, "Write a message first.").max(10000) });
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM.");
export const appointmentSchema = z.object({
  title: z.string().trim().min(1, "Enter what the appointment is for.").max(200),
  start: opt(z.string().datetime({ offset: true })),
  date: opt(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.")), time: opt(hhmm),
  duration: opt(z.coerce.number().int().min(5).max(720)),
  name: opt(z.string().trim().max(120)), email: opt(emailSchema), phone: opt(z.string().trim().max(40)),
  notes: opt(z.string().trim().max(2000)),
  conversationId: opt(uuidSchema),
}).refine((d) => d.start || (d.date && d.time), { message: "Pick a time." });
export const appointmentStatusSchema = z.object({ id: uuidSchema, status: z.enum(["booked", "completed", "cancelled", "no_show"]) });
export const publicBookingSchema = z.object({
  key: z.string().regex(/^[a-f0-9]{64}$/), start: z.string().datetime({ offset: true }),
  name: z.string().trim().min(1, "Enter your name.").max(120), email: emailSchema, phone: opt(z.string().trim().max(40)),
  note: opt(z.string().trim().max(1000)), website: z.string().max(0).optional(),
});
export const INVITE_ROLES = ["admin", "member", "viewer"] as const;
export const inviteSchema = z.object({ email: emailSchema, role: z.enum(INVITE_ROLES, { message: "Pick a role." }) });
export const memberRoleSchema = z.object({ userId: uuidSchema, role: z.enum(["owner", "admin", "member", "viewer"]) });
export const profileSchema = z.object({ fullName: z.string().trim().min(2, "Enter your name.").max(80) });
export const changePasswordSchema = z.object({ password: passwordSchema, confirm: z.string() }).refine((d) => d.password === d.confirm, { message: "The passwords do not match.", path: ["confirm"] });
