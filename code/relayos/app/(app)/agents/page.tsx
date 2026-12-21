import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge, PageHeader } from "@/components/ui";
import { AgentsForm } from "@/components/agents";
import { rerunAgents } from "@/lib/actions/agents";
import { loadAgentSettings } from "@/lib/agents/load";
import { aiConfigured } from "@/lib/ai/openai";
import { aiLimitFor } from "@/lib/ai/limits";
import { fmtDateTime } from "@/lib/format";
import { getAppContext } from "@/lib/workspace";
export const generateMetadata = titled("AI Agents");
const STATUS: Record<string, string> = { pending: "Queued", running: "Working", done: "Done", skipped: "Skipped", error: "Error" };
export default async function AgentsPage() {
  const t = await getT();
  const { supabase, current } = await getAppContext();
  const { settings, ready } = await loadAgentSettings(supabase, current.id);
  const [{ data: used }, { data: recent }] = await Promise.all([supabase.rpc("ai_usage_this_month", { ws: current.id }),
    supabase.from("conversations").select("id,subject,agent_status,agent_error,agent_run_at,ai_category,ai_urgency,ai_draft_at").eq("workspace_id", current.id).not("agent_status", "is", null).order("agent_run_at", { ascending: false, nullsFirst: true }).limit(15)]);
  const isAdmin = ["owner", "admin"].includes(current.role); const canWrite = current.role !== "viewer";
  return (<div className="mx-auto max-w-3xl space-y-8">
    <PageHeader title={t("AI Agents")} sub={t("Agents work in the background on every new customer message. They prepare; you decide. Nothing is sent to a customer without you.")} />
    {!ready && <p className="rounded-md border border-line p-3 text-sm text-danger"><Tr s="Agents need a database update: run supabase/migrations/0007_agents.sql in the Supabase SQL Editor." /></p>}
    {!aiConfigured() && <p className="rounded-md border border-line p-3 text-sm text-danger"><Tr s="AI is not configured on this server (OPENAI_API_KEY missing). Agents stay idle until it is added." /></p>}
    <AgentsForm initial={settings} isAdmin={isAdmin} />
    <p className="text-sm text-muted">{t("{n} of {max} AI actions used this month. Each agent step on a conversation counts as one. Rules live in", { n: used ?? 0, max: aiLimitFor(current.plan) })} <Link href="/automations" className="underline"><Tr s="Automations" /></Link>.</p>
    <section className="space-y-2"><h2 className="text-sm font-medium"><Tr s="Recent agent work" /></h2>
      {(recent ?? []).length === 0 ? <p className="text-sm text-muted"><Tr s="Nothing yet. New emails and website inquiries appear here within a minute of arriving." /></p> :
        <ul className="divide-y divide-line rounded-lg border border-line">{(recent ?? []).map((c) => (<li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
          <Link href={`/inbox/${c.id}`} className="min-w-0 flex-1 truncate hover:underline">{c.subject}</Link>
          {c.ai_urgency === "high" && <Badge tone="warn"><Tr s="Urgent" /></Badge>}{c.ai_category && <Badge>{c.ai_category.replace("_", " ")}</Badge>}{c.ai_draft_at && <Badge tone="good"><Tr s="Draft ready" /></Badge>}
          <span className={c.agent_status === "error" ? "text-danger" : "text-muted"}>{STATUS[c.agent_status ?? ""] ? t(STATUS[c.agent_status ?? ""]) : ""}</span>
          {c.agent_run_at && <time className="text-xs text-muted">{fmtDateTime(c.agent_run_at)}</time>}
          {canWrite && c.agent_status === "error" && <form action={rerunAgents}><input type="hidden" name="id" value={c.id} /><button className="text-xs underline"><Tr s="Retry" /></button></form>}
          {c.agent_error && <p className="w-full text-xs text-danger">{c.agent_error}</p>}</li>))}</ul>}</section>
  </div>);
}
