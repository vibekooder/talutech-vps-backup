"use server";
import { revalidatePath } from "next/cache";
import { getAppContext } from "@/lib/workspace";
import { uuidSchema } from "@/lib/validation";

export type AgentState = { error?: string; ok?: string } | undefined;
const on = (fd: FormData, k: string) => fd.get(k) === "on";

async function save(patch: Record<string, unknown>, what: string): Promise<AgentState> {
  const { supabase, current } = await getAppContext();
  if (!["owner", "admin"].includes(current.role)) return { error: "Only owners and admins can change this." };
  const { error } = await supabase.from("agent_settings").upsert({ workspace_id: current.id, ...patch });
  if (error) return { error: "Could not save. Was supabase/migrations/0007_agents.sql run?" };
  revalidatePath("/agents"); revalidatePath("/automations");
  return { ok: `${what} saved.` };
}

export async function saveAgents(_: AgentState, fd: FormData): Promise<AgentState> {
  return save({ triage_enabled: on(fd, "triage_enabled"), qualify_enabled: on(fd, "qualify_enabled"), draft_enabled: on(fd, "draft_enabled") }, "Agents");
}

export async function saveAutomations(_: AgentState, fd: FormData): Promise<AgentState> {
  const hours = Number(fd.get("urgent_task_hours")), score = Number(fd.get("hot_lead_score"));
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) return { error: "Urgent task due time must be 1 to 168 hours." };
  if (!Number.isInteger(score) || score < 1 || score > 100) return { error: "Hot lead score must be 1 to 100." };
  const raw = String(fd.get("assign_new_to") ?? "");
  const assign = raw === "" ? null : uuidSchema.safeParse(raw).success ? raw : undefined;
  if (assign === undefined) return { error: "Pick a team member." };
  return save({ spam_auto_close: on(fd, "spam_auto_close"), urgent_task: on(fd, "urgent_task"), urgent_task_hours: hours, assign_new_to: assign,
    hot_lead_task: on(fd, "hot_lead_task"), hot_lead_score: score }, "Automations");
}

/** Puts a conversation back in the agent queue (after an error, or to refresh the draft). */
export async function rerunAgents(fd: FormData) {
  const { supabase, current } = await getAppContext();
  if (current.role === "viewer") return;
  const id = uuidSchema.parse(fd.get("id"));
  await supabase.rpc("requeue_agents", { conv: id });
  revalidatePath(`/inbox/${id}`); revalidatePath("/agents");
}
