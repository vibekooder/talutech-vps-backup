import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { Badge, Button, Empty, PageHeader } from "@/components/ui";
import { InstructionsForm, KnowledgeForm } from "@/components/knowledge-forms";
import { deleteKnowledge } from "@/lib/actions/knowledge";
import { aiConfigured } from "@/lib/ai/openai";
import { label } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { getAppContext } from "@/lib/workspace";
export const generateMetadata = titled("Knowledge Base");
export default async function KnowledgePage() {
  const t = await getT();
  const { supabase, current } = await getAppContext();
  const [{ data: sources }, { data: ws }] = await Promise.all([
    supabase.from("knowledge_sources").select("id,title,kind,content,updated_at").eq("workspace_id", current.id).order("kind").order("title"),
    supabase.from("workspaces").select("ai_instructions").eq("id", current.id).single()]);
  const isAdmin = ["owner", "admin"].includes(current.role);
  const total = (sources ?? []).reduce((n, s) => n + s.content.length, 0);
  return (<div className="mx-auto max-w-3xl space-y-10">
    <PageHeader title={t("Knowledge Base")} sub={t("The facts your AI may use. It will not state prices, policies or services that are not written here.")} />
    {!aiConfigured() && <p role="status" className="rounded-md border border-line bg-surface p-3 text-sm">AI is not configured on this server yet. You can still add knowledge; drafts start working once <code>OPENAI_API_KEY</code>{" "}<Tr s="is set." /></p>}
    <section className="space-y-3"><h2 className="font-medium"><Tr s="AI instructions" /></h2><p className="text-sm text-muted">How the AI should write for your business.{!isAdmin && " Only owners and admins can change this."}</p>
      <InstructionsForm value={ws?.ai_instructions ?? ""} canEdit={isAdmin} /></section>
    <section className="space-y-4"><div className="flex items-end justify-between gap-3"><h2 className="font-medium"><Tr s="Entries" /></h2><p className="text-xs text-muted">{(sources ?? []).length} entries · {total.toLocaleString("en")} characters</p></div>
      {isAdmin && <details className="rounded-lg border border-line bg-surface p-4" open={(sources ?? []).length === 0}><summary className="cursor-pointer list-none font-medium"><Tr s="Add entry" /></summary><div className="mt-4"><KnowledgeForm /></div></details>}
      {(sources ?? []).length === 0 ? <Empty title={t("No knowledge yet")}><Tr s="Start with your services, prices, opening hours and common questions. Clear, specific facts give the best drafts." /></Empty> : (
        <ul className="divide-y divide-line rounded-lg border border-line">{(sources ?? []).map((s) => (<li key={s.id} className="p-4"><details>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3"><span className="min-w-0"><span className="font-medium">{s.title}</span> <Badge>{t(label(s.kind))}</Badge></span><span className="shrink-0 text-xs text-muted">{s.content.length.toLocaleString("en")} chars · {fmtDate(s.updated_at)}</span></summary>
          <div className="mt-4 space-y-4">{isAdmin ? <KnowledgeForm entry={s} /> : <p className="whitespace-pre-wrap text-sm">{s.content}</p>}
            {isAdmin && <details className="text-sm"><summary className="cursor-pointer list-none text-danger"><Tr s="Delete entry…" /></summary><form action={deleteKnowledge} className="mt-2 flex items-center gap-3"><input type="hidden" name="id" value={s.id} /><span className="text-muted"><Tr s="The AI will stop using this information." /></span><Button variant="outline" type="submit" className="text-danger"><Tr s="Yes, delete" /></Button></form></details>}</div>
        </details></li>))}</ul>)}</section>
  </div>);
}
