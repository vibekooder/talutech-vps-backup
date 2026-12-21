import { getLocale } from "@/lib/i18n/server";
import { intlLocale } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Select, statusTone } from "@/components/ui";
import { CONVERSATION_STATUSES, label } from "@/lib/constants";
import { fmtDateTime } from "@/lib/format";
import { updateConversation } from "@/lib/actions/crm";
import { summarizeConversation } from "@/lib/actions/ai";
import { AIActionButton, ReplyComposer, type AgentDraft } from "@/components/ai";
import { rerunAgents } from "@/lib/actions/agents";
import { getAppContext, getMembers } from "@/lib/workspace";
import { uuidSchema } from "@/lib/validation";
import { BookFromConversation } from "@/components/booking";
import { nextFreeSlots } from "@/lib/booking/data";
import { fmtSlot } from "@/lib/booking/slots";
export const generateMetadata = titled("Conversation");
export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const intl = intlLocale(await getLocale());
  const t = await getT();
  const { id } = await params; if (!uuidSchema.safeParse(id).success) notFound();
  const { supabase, current } = await getAppContext();
  const { data: conv } = await supabase.from("conversations").select("*").eq("id", id).eq("workspace_id", current.id).maybeSingle();
  if (!conv) notFound();
  const [{ data: msgs }, members, cust] = await Promise.all([
    supabase.from("messages").select("id,kind,body,author_id,created_at,email_message_id").eq("conversation_id", id).order("created_at"),
    getMembers(supabase, current.id),
    conv.customer_id ? supabase.from("customers").select("name,email,phone").eq("id", conv.customer_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const { data: mailbox } = await supabase.from("mail_accounts").select("email_address").eq("workspace_id", current.id).maybeSingle();
  const emailTo = mailbox && cust.data?.email ? cust.data.email : null;
  const [{ settings: bk, slots }, { data: appts }] = await Promise.all([nextFreeSlots(supabase, current.id, 40),
    supabase.from("appointments").select("id,title,starts_at,status").eq("conversation_id", id).neq("status", "cancelled").order("starts_at")]);
  const slotOptions = slots.map((s) => ({ start: s.start.toISOString(), label: fmtSlot(s.start, bk.timezone, true, intl), day: "" }));
  const canWrite = current.role !== "viewer";
  return (<div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[1fr_280px]">
    <div className="min-w-0 space-y-6">
      <div><Link href="/inbox" className="text-sm text-muted hover:text-fg"><Tr s="← Inbox" /></Link><h1 className="mt-2 text-xl font-semibold tracking-tight">{conv.subject}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">{cust.data?.name ?? t("Unknown sender")}{cust.data?.email && <span>· {cust.data.email}</span>}<Badge>{conv.channel === "email" ? t("Email") : conv.channel === "web_form" ? t("Website") : t("Internal")}</Badge><Badge tone={statusTone(conv.status)}>{t(label(conv.status))}</Badge></p></div>
      <ol className="space-y-3">{(msgs ?? []).map((m) => { const author = members.find((x) => x.id === m.author_id)?.name ?? t("Team"); return (
        <li key={m.id} className={`flex ${m.kind === "outbound" ? "justify-end" : "justify-start"}`}>
          <div className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm ${m.kind === "internal" ? "w-full max-w-full rounded-lg border border-dashed border-line bg-bg" : m.kind === "outbound" ? "rounded-br-md bg-fg text-bg" : "rounded-bl-md border border-line bg-surface"}`}>
            <p className={`mb-1 text-xs ${m.kind === "outbound" ? "opacity-70" : "text-muted"}`}>{m.kind === "inbound" ? `${cust.data?.name ?? t("Customer")}${m.email_message_id ? ` · ${t("email")}` : ""}` : m.kind === "outbound" ? `${author} · ${t(m.email_message_id ? "sent by email" : "logged reply")}` : `${t("Internal note")} · ${author}`} · {fmtDateTime(m.created_at)}</p>
            <p className="whitespace-pre-wrap break-words">{m.body}</p></div></li>); })}</ol>
      {canWrite && <ReplyComposer key={conv.ai_draft_at ?? "none"} conversationId={conv.id} emailTo={emailTo} agentDraft={conv.ai_draft && conv.ai_draft_meta ? ({ reply: conv.ai_draft, meta: conv.ai_draft_meta } as AgentDraft) : null} />}
    </div>
    <aside className="space-y-4 text-sm lg:sticky lg:top-6 lg:self-start [&>section]:rounded-lg [&>section]:border [&>section]:border-line [&>section]:p-4">
      {conv.agent_status && <section className="space-y-1"><h2 className="font-medium"><Tr s="Agents" /></h2>
        <p className={conv.agent_status === "error" ? "text-danger" : "text-muted"}>{conv.agent_status === "error" ? (conv.agent_error ?? t("Something went wrong.")) : t({ pending: "Queued, working within a minute.", running: "Working on it…", done: "Done.", skipped: "No agent is turned on." }[conv.agent_status as string] ?? "")}{conv.ai_urgency === "high" && <> <Badge tone="warn"><Tr s="Urgent" /></Badge></>}</p>
        {canWrite && ["done", "error", "skipped"].includes(conv.agent_status) && <form action={rerunAgents}><input type="hidden" name="id" value={conv.id} /><button className="text-xs underline">{conv.agent_status === "error" ? t("Retry") : t("Run agents again")}</button></form>}</section>}
      <section className="space-y-2"><h2 className="font-medium"><Tr s="AI summary" /></h2>
        {conv.ai_summary ? <div className="space-y-2 rounded-md bg-surface p-3"><p className="whitespace-pre-wrap">{conv.ai_summary}</p>{conv.ai_next_action && <p><span className="text-muted"><Tr s="Next:" />{" "}</span>{conv.ai_next_action}</p>}{conv.ai_category && <Badge>{t(label(conv.ai_category.replace("_", " ")))}</Badge>}<p className="text-xs text-muted">{t("Updated {d}", { d: conv.ai_updated_at ? fmtDateTime(conv.ai_updated_at) : "" })}</p></div> : <p className="text-muted"><Tr s="No summary yet." /></p>}
        {canWrite && <AIActionButton action={summarizeConversation} id={conv.id} idleLabel={conv.ai_summary ? t("Refresh summary") : t("Summarize")} pendingLabel={t("Summarizing…")} />}</section>
      <section className="space-y-2"><h2 className="font-medium"><Tr s="Appointment" /></h2>
        {(appts ?? []).length > 0 && <ul className="space-y-1">{(appts ?? []).map((a) => <li key={a.id}><Link href="/calendar" className="underline">{fmtSlot(new Date(a.starts_at), bk.timezone, true, intl)}</Link> <span className="text-muted">{a.title}{a.status !== "booked" ? ` · ${t(label(a.status.replace("_", " ")))}` : ""}</span></li>)}</ul>}
        {canWrite ? <BookFromConversation conversationId={conv.id} slots={slotOptions} defaultTitle={conv.subject.slice(0, 200)} /> : (appts ?? []).length === 0 && <p className="text-muted"><Tr s="None booked." /></p>}</section>
      <section><h2 className="mb-2 font-medium"><Tr s="Customer" /></h2>{cust.data ? <div className="space-y-0.5 text-muted"><p className="text-fg">{cust.data.name}</p>{cust.data.email && <p>{cust.data.email}</p>}{cust.data.phone && <p>{cust.data.phone}</p>}</div> : <p className="text-muted"><Tr s="Unknown" /></p>}
        {conv.lead_id && <Link href={`/leads/${conv.lead_id}`} className="mt-2 inline-block underline"><Tr s="Open lead" /></Link>}</section>
      <section><h2 className="mb-2 font-medium"><Tr s="Status" />{" "}<Badge tone={statusTone(conv.status)}>{t(label(conv.status))}</Badge></h2>
        <form action={updateConversation} className="space-y-2"><input type="hidden" name="id" value={conv.id} />
          <Select name="status" defaultValue={conv.status} disabled={!canWrite} aria-label={t("Status")} className="w-full">{CONVERSATION_STATUSES.map((s) => <option key={s} value={s}>{t(label(s))}</option>)}</Select>
          <Select name="assignedTo" defaultValue={conv.assigned_to ?? ""} disabled={!canWrite} aria-label={t("Assigned to")} className="w-full"><option value="">{t("Unassigned")}</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          {canWrite && <Button type="submit" variant="outline"><Tr s="Update" /></Button>}</form></section>
    </aside></div>);
}
