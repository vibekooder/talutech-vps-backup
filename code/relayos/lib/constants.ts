export const LEAD_STATUSES = ["new", "contacted", "qualified", "proposal", "won", "lost"] as const;
export const LEAD_PRIORITIES = ["low", "medium", "high"] as const;
export const CONVERSATION_STATUSES = ["open", "pending", "closed"] as const;
export const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Display name of a lead source; unknown sources are shown as stored. */
export const SOURCE_LABELS: Record<string, string> = { email: "Email", web_form: "Website", booking: "Online booking", manual: "Manual" };
export const sourceLabel = (s: string) => SOURCE_LABELS[s] ?? s;
export const ACTIVITY_LABELS: Record<string, string> = {
  "workspace.created": "Workspace created", "lead.created": "Lead created", "lead.status_changed": "Lead status changed",
  "lead.assigned": "Lead assigned", "lead.note_added": "Note added", "task.created": "Task created", "task.completed": "Task completed",
  "task.reopened": "Task reopened", "message.sent": "Reply logged", "conversation.status_changed": "Conversation status changed", "inquiry.received": "Website inquiry received",
  "ai.draft_reply": "AI drafted a reply", "ai.summarize": "AI summarized a conversation", "ai.qualify_lead": "AI qualified a lead",
  "email.received": "Email received", "mailbox.connected": "Mailbox connected", "mailbox.disconnected": "Mailbox disconnected",
  "member.invited": "Teammate invited", "member.joined": "Teammate joined", "member.removed": "Teammate removed", "member.left": "Teammate left", "member.role_changed": "Role changed",
  "appointment.booked": "Appointment booked", "appointment.completed": "Appointment done", "appointment.cancelled": "Appointment cancelled", "appointment.no_show": "Customer did not show up",
};
/** Readable fallback for actions without a label: "appointment.no_show" -> "Appointment no show". */
export const activityLabel = (a: string) => ACTIVITY_LABELS[a] ?? (a.charAt(0).toUpperCase() + a.slice(1)).replace(/[._]/g, " ");
export const KNOWLEDGE_KINDS = ["business", "services", "pricing", "faq", "policy", "other"] as const;
