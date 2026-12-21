"use server";
import { revalidatePath } from "next/cache";
import { getAppContext } from "@/lib/workspace";
import { firstError, instructionsSchema, knowledgeSchema, must, uuidSchema } from "@/lib/validation";
import type { FormState } from "./auth";

export async function createKnowledge(_: FormState, fd: FormData): Promise<FormState> {
  const { supabase, current, user } = await getAppContext();
  const parsed = knowledgeSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { error } = await supabase.from("knowledge_sources").insert({ workspace_id: current.id, ...parsed.data, created_by: user.id });
  if (error) return { error: "Could not save. Only owners and admins can edit the knowledge base." };
  revalidatePath("/knowledge"); return undefined;
}
export async function updateKnowledge(_: FormState, fd: FormData): Promise<FormState> {
  const { supabase, current } = await getAppContext();
  const id = uuidSchema.safeParse(fd.get("id")); const parsed = knowledgeSchema.safeParse(Object.fromEntries(fd));
  if (!id.success) return { error: "Unknown entry." };
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { data, error } = await supabase.from("knowledge_sources").update(parsed.data).eq("id", id.data).eq("workspace_id", current.id).select("id");
  if (error || !data?.length) return { error: "Could not save. Only owners and admins can edit the knowledge base." };
  revalidatePath("/knowledge"); return undefined;
}
export async function deleteKnowledge(fd: FormData) {
  const { supabase, current } = await getAppContext();
  const { error } = await supabase.from("knowledge_sources").delete().eq("id", must(uuidSchema, fd.get("id"))).eq("workspace_id", current.id);
  if (error) throw new Error("Could not delete. Only owners and admins can edit the knowledge base.");
  revalidatePath("/knowledge");
}
export async function saveInstructions(_: FormState, fd: FormData): Promise<FormState> {
  const { supabase, current } = await getAppContext();
  const parsed = instructionsSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { data, error } = await supabase.from("workspaces").update({ ai_instructions: parsed.data.instructions }).eq("id", current.id).select("id");
  if (error || !data?.length) return { error: "Only owners and admins can change AI instructions." };
  revalidatePath("/knowledge"); return undefined;
}
