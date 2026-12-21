import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { KnowledgeChunk } from "./prompts";
type DB = Awaited<ReturnType<typeof createClient>>;
const SMALL_KB_CHARS = 12_000;
/** Small knowledge bases are sent whole; larger ones use full-text retrieval (RAG). RLS scopes both. */
export async function loadKnowledge(supabase: DB, workspaceId: string, query: string): Promise<KnowledgeChunk[]> {
  const { data: sources } = await supabase.from("knowledge_sources").select("id,title,kind,content").eq("workspace_id", workspaceId).order("created_at").limit(200);
  const all = sources ?? [];
  if (all.reduce((n, s) => n + s.content.length, 0) <= SMALL_KB_CHARS) return all.map((s) => ({ source_id: s.id, title: s.title, kind: s.kind, content: s.content }));
  const { data } = await supabase.rpc("search_knowledge", { ws: workspaceId, q: query, k: 8 });
  const hits = (data ?? []) as { source_id: string; title: string; kind: string; content: string }[];
  const business = all.filter((s) => s.kind === "business").slice(0, 2).map((s) => ({ source_id: s.id, title: s.title, kind: s.kind, content: s.content.slice(0, 1500) }));
  const seen = new Set(hits.map((h) => h.source_id));
  return [...business.filter((b) => !seen.has(b.source_id)), ...hits];
}
