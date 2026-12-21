import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Field, Select, Textarea, statusTone } from "@/components/ui";
import { activityLabel, LEAD_PRIORITIES, LEAD_STATUSES, label } from "@/lib/constants";
import { fmtDateTime } from "@/lib/format";
import { addNote, createTask, deleteLead, toggleTask, updateLead } from "@/lib/actions/crm";
import { qualifyLead } from "@/lib/actions/ai";
import { AIActionButton } from "@/components/ai";
import { getAppContext, getMembers } from "@/lib/workspace";
import { uuidSchema } from "@/lib/validation";
export const generateMetadata = titled("Lead");
export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const { id } = await params; if (!uuidSchema.safeParse(id).success) notFound();
  const { supabase, current } = await getAppContext();
  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).eq("workspace_id", current.id).maybeSingle();
  if (!lead) notFound();
  const [members, notes, tasks, convs, activity, cust] = await Promise.all([
    getMembers(supabase, current.id),
    supabase.from("lead_notes").select("id,body,author_id,created_at").eq("lead_id", id).order("created_at", { ascending: false }),
    supabase.from("tasks").select("id,title,status,due_at").eq("lead_id", id).order("created_at", { ascending: false }),
    supabase.from("conversations").select("id,subject,status").eq("lead_id", id),
    supabase.from("activity_logs").select("id,action,metadata,created_at").eq("workspace_id", current.id).eq("entity_id", id).order("created_at", { ascending: false }).limit(20),
    lead.customer_id ? supabase.from("customers").select("name,email,phone,company").eq("id", lead.customer_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const canWrite = current.role !== "viewer"; const isAdmin = ["owner", "admin"].includes(current.role);
  const who = (uid: string | null) => members.find((m) => m.id === uid)?.name ?? t("Someone");
  return (<div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[1fr_300px]">
    <div className="min-w-0 space-y-8">
      <div><Link href="/leads" className="text-sm text-muted hover:text-fg"><Tr s="← Leads" /></Link><div className="mt-2 flex items-center gap-3"><h1 className="text-2xl font-semibold tracking-tight">{lead.title}</h1><Badge tone={statusTone(lead.status)}>{t(label(lead.status))}</Badge></div></div>
      <form action={updateLead} className="grid gap-4 rounded-lg border border-line p-5 sm:grid-cols-2"><input type="hidden" name="id" value={lead.id} />
        <div className="sm:col-span-2"><Field label={t("Title")} id="title" defaultValue={lead.title} required maxLength={200} disabled={!canWrite} /></div>
        <div className="space-y-1.5"><label htmlFor="status" className="text-sm font-medium"><Tr s="Status" /></label><Select id="status" name="status" defaultValue={lead.status} disabled={!canWrite} className="w-full">{LEAD_STATUSES.map((s) => <option key={s} value={s}>{t(label(s))}</option>)}</Select></div>
        <div className="space-y-1.5"><label htmlFor="priority" className="text-sm font-medium"><Tr s="Priority" /></label><Select id="priority" name="priority" defaultValue={lead.priority} disabled={!canWrite} className="w-full">{LEAD_PRIORITIES.map((s) => <option key={s} value={s}>{t(label(s))}</option>)}</Select></div>
        <div className="space-y-1.5"><label htmlFor="assignedTo" className="text-sm font-medium"><Tr s="Assigned to" /></label><Select id="assignedTo" name="assignedTo" defaultValue={lead.assigned_to ?? ""} disabled={!canWrite} className="w-full"><option value="">{t("Unassigned")}</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></div>
        <Field label={t("Value (EUR)")} id="value" type="number" min={0} step="0.01" defaultValue={lead.value_cents != null ? lead.value_cents / 100 : ""} disabled={!canWrite} />
        <div className="sm:col-span-2"><Field label={t("Tags (comma separated)")} id="tags" defaultValue={lead.tags.join(", ")} disabled={!canWrite} /></div>
        {canWrite && <div className="sm:col-span-2"><Button type="submit"><Tr s="Save changes" /></Button></div>}</form>
      <section><h2 className="mb-3 text-sm font-medium"><Tr s="Notes" /></h2>
        {canWrite && <form action={addNote} className="mb-4 space-y-2"><input type="hidden" name="leadId" value={lead.id} /><Textarea name="body" rows={3} placeholder={t("Add an internal note")} required maxLength={5000} aria-label={t("Note")} /><Button type="submit" variant="outline"><Tr s="Add note" /></Button></form>}
        {(notes.data ?? []).length === 0 ? <p className="text-sm text-muted"><Tr s="No notes yet." /></p> : <ul className="space-y-3">{(notes.data ?? []).map((n) => (<li key={n.id} className="rounded-lg border border-line p-3 text-sm"><p className="whitespace-pre-wrap">{n.body}</p><p className="mt-2 text-xs text-muted">{who(n.author_id)} · {fmtDateTime(n.created_at)}</p></li>))}</ul>}</section>
    </div>
    <aside className="space-y-6 text-sm">
      <section className="space-y-2"><h2 className="font-medium"><Tr s="AI qualification" /></h2>
        {lead.ai_score != null ? <div className="space-y-2 rounded-md bg-surface p-3"><p className="flex items-center gap-2"><span className="text-2xl font-semibold tabular-nums">{lead.ai_score}</span><span className="text-muted">/ 100</span>{lead.ai_fit && <Badge tone={lead.ai_fit === "hot" ? "good" : "muted"}>{t(label(lead.ai_fit))}</Badge>}</p>
          {lead.ai_suggested_status && lead.ai_suggested_status !== lead.status && <p><span className="text-muted"><Tr s="Suggested status:" />{" "}</span>{t(label(lead.ai_suggested_status))}</p>}
          {lead.ai_reasoning && <p className="whitespace-pre-wrap">{lead.ai_reasoning}</p>}{lead.ai_next_action && <p><span className="text-muted"><Tr s="Next:" />{" "}</span>{lead.ai_next_action}</p>}
          <p className="text-xs text-muted">Updated {lead.ai_updated_at ? fmtDateTime(lead.ai_updated_at) : ""}. Suggestions only; change the status yourself.</p></div> : <p className="text-muted"><Tr s="Not qualified yet." /></p>}
        {canWrite && <AIActionButton action={qualifyLead} id={lead.id} idleLabel={lead.ai_score != null ? t("Re-qualify") : t("Qualify with AI")} pendingLabel={t("Qualifying…")} />}</section>
      <section><h2 className="mb-2 font-medium"><Tr s="Contact" /></h2>{cust.data ? <div className="space-y-0.5 text-muted"><p className="text-fg">{cust.data.name}</p>{cust.data.email && <p>{cust.data.email}</p>}{cust.data.phone && <p>{cust.data.phone}</p>}{cust.data.company && <p>{cust.data.company}</p>}</div> : <p className="text-muted"><Tr s="No contact attached." /></p>}</section>
      {(convs.data ?? []).length > 0 && <section><h2 className="mb-2 font-medium"><Tr s="Conversations" /></h2><ul className="space-y-1">{(convs.data ?? []).map((c) => <li key={c.id}><Link href={`/inbox/${c.id}`} className="hover:underline">{c.subject}</Link> <Badge tone={statusTone(c.status)}>{t(label(c.status))}</Badge></li>)}</ul></section>}
      <section><h2 className="mb-2 font-medium"><Tr s="Tasks" /></h2>
        <ul className="space-y-1">{(tasks.data ?? []).map((task) => (<li key={task.id} className="flex items-center gap-2"><form action={toggleTask}><input type="hidden" name="id" value={task.id} /><input type="hidden" name="done" value={String(task.status !== "done")} /><button aria-label={task.status === "done" ? t("Reopen task") : t("Complete task")} disabled={!canWrite} className="grid h-4 w-4 place-items-center rounded border border-line text-[10px]">{task.status === "done" ? "✓" : ""}</button></form><span className={task.status === "done" ? "text-muted line-through" : ""}>{task.title}</span></li>))}</ul>
        {canWrite && <form action={createTask} className="mt-2 flex gap-2"><input type="hidden" name="leadId" value={lead.id} /><input name="title" required maxLength={200} placeholder={t("New task")} aria-label={t("New task")} className="h-8 min-w-0 flex-1 rounded-md border border-line bg-bg px-2.5 text-sm" /><Button variant="outline" type="submit" className="h-8 px-3"><Tr s="Add" /></Button></form>}</section>
      <section><h2 className="mb-2 font-medium"><Tr s="Activity" /></h2><ul className="space-y-2">{(activity.data ?? []).map((a) => (<li key={a.id}><p>{t(activityLabel(a.action))}{a.metadata?.to ? `: ${t(label(String(a.metadata.from ?? "")))} → ${t(label(String(a.metadata.to)))}` : ""}</p><p className="text-xs text-muted">{fmtDateTime(a.created_at)}</p></li>))}</ul></section>
      {isAdmin && <details className="rounded-md border border-line p-3"><summary className="cursor-pointer list-none text-danger"><Tr s="Delete lead…" /></summary><form action={deleteLead} className="mt-3 space-y-2"><p className="text-muted"><Tr s="This permanently removes the lead, its notes and tasks." /></p><input type="hidden" name="id" value={lead.id} /><Button variant="outline" type="submit" className="text-danger"><Tr s="Yes, delete this lead" /></Button></form></details>}
    </aside></div>);
}
