"use client";
import { useT } from "@/components/i18n";
import { Tr } from "@/components/i18n-bits";
import { useActionState, useState, useTransition } from "react";
import { Send, Sparkles } from "lucide-react";
import { Badge, Button, FormError, Textarea } from "@/components/ui";
import { generateDraft, type AIState } from "@/lib/actions/ai";
import { sendMessage } from "@/lib/actions/crm";
import { sendEmailReply } from "@/lib/actions/mail";
import type { Draft } from "@/lib/ai/schemas";
import { label } from "@/lib/constants";

export type AgentDraft = { reply: string; meta: { category: Draft["category"]; confidence: Draft["confidence"]; missing_information: string[]; sources: { id: string; title: string }[] } };
export function ReplyComposer({ conversationId, emailTo, agentDraft }: { conversationId: string; emailTo?: string | null; agentDraft?: AgentDraft | null }) {
  const t = useT();
  const [text, setText] = useState(agentDraft?.reply ?? ""); const [error, setError] = useState<string>();
  const [draft, setDraft] = useState<{ draft: Draft; sources: { id: string; title: string }[]; byAgent?: boolean } | null>(agentDraft ? {
    draft: { reply: agentDraft.reply, category: agentDraft.meta.category, confidence: agentDraft.meta.confidence, missing_information: agentDraft.meta.missing_information ?? [], used_source_ids: [] },
    sources: agentDraft.meta.sources ?? [], byAgent: true } : null);
  const [drafting, startDraft] = useTransition(); const [saving, startSave] = useTransition();
  const askAI = () => startDraft(async () => {
    setError(undefined);
    const r = await generateDraft(conversationId);
    if ("error" in r) return setError(r.error);
    setDraft(r); setText(r.draft.reply);
  });
  const save = (kind: "outbound" | "internal") => startSave(async () => {
    if (!text.trim()) return setError("Write a message first.");
    const fd = new FormData(); fd.set("conversationId", conversationId); fd.set("kind", kind); fd.set("body", text);
    try { await sendMessage(fd); setText(""); setDraft(null); setError(undefined); } catch (e) { setError((e as Error).message); }
  });
  const email = () => startSave(async () => {
    if (!text.trim()) return setError("Write a message first.");
    const fd = new FormData(); fd.set("conversationId", conversationId); fd.set("body", text);
    const r = await sendEmailReply(fd);
    if (r.error) return setError(r.error);
    setText(""); setDraft(null); setError(undefined);
  });
  return (<div className="space-y-3 rounded-lg border border-line p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium"><Tr s="Reply" /></p>
      <Button type="button" variant="outline" onClick={askAI} disabled={drafting}><Sparkles size={14} />{drafting ? "Drafting…" : draft ? t("Draft again") : t("Draft with AI")}</Button></div>
    {draft && (<div className="space-y-1.5 rounded-md bg-surface p-3 text-xs" aria-live="polite">
      <p className="flex flex-wrap items-center gap-2"><span className="text-muted">{draft.byAgent ? t("Prepared by the Reply drafter agent") : t("AI draft")}</span><Badge>{t(label(draft.draft.category.replace("_", " ")))}</Badge><Badge tone={draft.draft.confidence === "high" ? "good" : "muted"}>{t(`${label(draft.draft.confidence)} confidence`)}</Badge></p>
      {draft.draft.missing_information.length > 0 && <div><p className="font-medium"><Tr s="Not in your knowledge base, so check before sending:" /></p><ul className="ml-4 list-disc text-muted">{draft.draft.missing_information.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      <p className="text-muted">{draft.sources.length ? t("Based on: {list}", { list: draft.sources.map((s) => s.title).join(", ") }) : t("No knowledge base entries were used.")} {t("Review and edit before saving.")}</p></div>)}
    <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} maxLength={10000} aria-label={t("Message")} placeholder={t("Write a reply or an internal note")} />
    <FormError message={error} />
    <div className="flex flex-wrap items-center gap-2">
      {emailTo && <Button type="button" onClick={email} disabled={saving}><Send size={14} />{saving ? t("Sending…") : t("Send email")}</Button>}
      <Button type="button" variant={emailTo ? "outline" : "primary"} onClick={() => save("outbound")} disabled={saving}>{saving && !emailTo ? t("Saving…") : t("Log reply")}</Button>
      <Button type="button" variant="outline" onClick={() => save("internal")} disabled={saving}><Tr s="Add internal note" /></Button>
      <p className="text-xs text-muted">{emailTo ? t("“Send email” delivers to {to} from your connected mailbox. “Log reply” only records an answer given another way.", { to: emailTo }) : t("Nothing is sent automatically. Connect a mailbox in Settings to send replies by email.")}</p></div>
  </div>);
}

export function AIActionButton({ action, id, idleLabel, pendingLabel }: { action: (s: AIState, fd: FormData) => Promise<AIState>; id: string; idleLabel: string; pendingLabel: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (<form action={formAction} className="space-y-2"><input type="hidden" name="id" value={id} />
    <Button type="submit" variant="outline" disabled={pending} className="h-8 px-3"><Sparkles size={14} />{pending ? pendingLabel : idleLabel}</Button>
    <FormError message={state?.error} /></form>);
}
