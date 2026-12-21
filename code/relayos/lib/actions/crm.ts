"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAppContext } from "@/lib/workspace";
import { conversationUpdateSchema, firstError, messageSchema, must, newLeadSchema, noteSchema, taskSchema, updateLeadSchema, uuidSchema, workspaceSchema } from "@/lib/validation";
import type { FormState } from "./auth";

const check = (error: { message: string } | null, what: string) => { if (error) throw new Error(`Could not ${what}. You may not have permission.`); };

export async function createLead(_: FormState, fd: FormData): Promise<FormState> {
  const { supabase, current, user } = await getAppContext();
  const parsed = newLeadSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  let customerId: string | null = null;
  if (d.name || d.email) {
    if (d.email) { const { data } = await supabase.from("customers").select("id").eq("workspace_id", current.id).eq("email", d.email).maybeSingle(); customerId = data?.id ?? null; }
    if (!customerId) {
      const { data, error } = await supabase.from("customers").insert({ workspace_id: current.id, name: d.name ?? d.email!, email: d.email ?? null, phone: d.phone ?? null, created_by: user.id }).select("id").single();
      if (error) return { error: "Could not save the contact. You may not have permission." };
      customerId = data.id;
    }
  }
  const { data, error } = await supabase.from("leads").insert({ workspace_id: current.id, customer_id: customerId, title: d.title, source: d.source, priority: d.priority, tags: d.tags, created_by: user.id }).select("id").single();
  if (error) return { error: "Could not create the lead. You may not have permission." };
  redirect(`/leads/${data.id}`);
}
export async function updateLead(fd: FormData) {
  const { supabase, current } = await getAppContext();
  const d = must(updateLeadSchema, Object.fromEntries(fd));
  const { error } = await supabase.from("leads").update({ title: d.title, status: d.status, priority: d.priority, assigned_to: d.assignedTo, value_cents: d.value === undefined ? null : Math.round(d.value * 100), tags: d.tags }).eq("id", d.id).eq("workspace_id", current.id);
  check(error, "update the lead"); revalidatePath(`/leads/${d.id}`); revalidatePath("/leads"); revalidatePath("/dashboard");
}
export async function deleteLead(fd: FormData) {
  const { supabase, current } = await getAppContext();
  const id = must(uuidSchema, fd.get("id"));
  const { error } = await supabase.from("leads").delete().eq("id", id).eq("workspace_id", current.id);
  check(error, "delete the lead (admins only)"); redirect("/leads");
}
export async function addNote(fd: FormData) {
  const { supabase, current, user } = await getAppContext();
  const d = must(noteSchema, Object.fromEntries(fd));
  const { error } = await supabase.from("lead_notes").insert({ workspace_id: current.id, lead_id: d.leadId, body: d.body, author_id: user.id });
  check(error, "add the note"); revalidatePath(`/leads/${d.leadId}`);
}
export async function createTask(fd: FormData) {
  const { supabase, current, user } = await getAppContext();
  const d = must(taskSchema, Object.fromEntries(fd));
  const { error } = await supabase.from("tasks").insert({ workspace_id: current.id, title: d.title, due_at: d.due ? `${d.due}T12:00:00Z` : null, assigned_to: d.assignedTo ?? null, lead_id: d.leadId ?? null, conversation_id: d.conversationId ?? null, created_by: user.id });
  check(error, "create the task"); revalidatePath("/tasks"); revalidatePath("/dashboard");
  if (d.leadId) revalidatePath(`/leads/${d.leadId}`);
}
export async function toggleTask(fd: FormData) {
  const { supabase, current } = await getAppContext();
  const id = must(uuidSchema, fd.get("id")); const done = fd.get("done") === "true";
  const { error } = await supabase.from("tasks").update({ status: done ? "done" : "open" }).eq("id", id).eq("workspace_id", current.id);
  check(error, "update the task"); revalidatePath("/tasks"); revalidatePath("/dashboard");
}
export async function deleteTask(fd: FormData) {
  const { supabase, current } = await getAppContext();
  const { error } = await supabase.from("tasks").delete().eq("id", must(uuidSchema, fd.get("id"))).eq("workspace_id", current.id);
  check(error, "delete the task"); revalidatePath("/tasks"); revalidatePath("/dashboard");
}
export async function sendMessage(fd: FormData) {
  const { supabase, current, user } = await getAppContext();
  const d = must(messageSchema, Object.fromEntries(fd));
  const { error } = await supabase.from("messages").insert({ workspace_id: current.id, conversation_id: d.conversationId, kind: d.kind, body: d.body, author_id: user.id });
  check(error, "save the message");
  if (d.kind === "outbound") await supabase.from("conversations").update({ ai_draft: null, ai_draft_meta: null, ai_draft_at: null }).eq("id", d.conversationId).eq("workspace_id", current.id); // the prepared draft is used up
  revalidatePath(`/inbox/${d.conversationId}`); revalidatePath("/inbox");
}
export async function updateConversation(fd: FormData) {
  const { supabase, current } = await getAppContext();
  const d = must(conversationUpdateSchema, Object.fromEntries(fd));
  const { error } = await supabase.from("conversations").update({ status: d.status, assigned_to: d.assignedTo }).eq("id", d.id).eq("workspace_id", current.id);
  check(error, "update the conversation"); revalidatePath(`/inbox/${d.id}`); revalidatePath("/inbox"); revalidatePath("/dashboard");
}
export async function renameWorkspace(fd: FormData) {
  const { supabase, current } = await getAppContext();
  const d = must(workspaceSchema, Object.fromEntries(fd));
  const { error } = await supabase.from("workspaces").update({ name: d.name }).eq("id", current.id);
  check(error, "rename the workspace (admins only)"); revalidatePath("/", "layout");
}
export async function rotateIntakeKey() {
  const { supabase, current } = await getAppContext();
  const { error } = await supabase.rpc("rotate_intake_key", { ws: current.id });
  check(error, "rotate the form key (admins only)"); revalidatePath("/settings");
}
