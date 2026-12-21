import "server-only";
import { DEFAULT_AGENT_SETTINGS, type AgentSettings } from "./rules";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadAgentSettings(db: { from: (t: string) => any }, workspaceId: string): Promise<{ settings: AgentSettings; ready: boolean }> {
  const { data, error } = await db.from("agent_settings").select("*").eq("workspace_id", workspaceId).maybeSingle();
  return { settings: { ...DEFAULT_AGENT_SETTINGS, ...(data ?? {}) }, ready: !error };
}
