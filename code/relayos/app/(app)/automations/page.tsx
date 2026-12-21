import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { AutomationsForm } from "@/components/agents";
import { loadAgentSettings } from "@/lib/agents/load";
import { getAppContext, getMembers } from "@/lib/workspace";
export const generateMetadata = titled("Automations");
export default async function AutomationsPage() {
  const t = await getT();
  const { supabase, current } = await getAppContext();
  const [{ settings, ready }, members] = await Promise.all([loadAgentSettings(supabase, current.id), getMembers(supabase, current.id)]);
  return (<div className="mx-auto max-w-3xl space-y-6">
    <PageHeader title={t("Automations")} sub={t("Rules that run after the agents, on every new customer message.")} />
    {!ready && <p className="rounded-md border border-line p-3 text-sm text-danger"><Tr s="Run supabase/migrations/0007_agents.sql in the Supabase SQL Editor first." /></p>}
    <AutomationsForm initial={settings} isAdmin={["owner", "admin"].includes(current.role)} members={members.filter((m) => m.role !== "viewer").map((m) => ({ id: m.id, name: m.name }))} triageOn={settings.triage_enabled} />
  </div>);
}
