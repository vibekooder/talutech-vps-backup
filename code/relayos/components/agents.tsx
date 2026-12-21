"use client";
import { useT } from "@/components/i18n";
import { Tr } from "@/components/i18n-bits";
import { useActionState, useState } from "react";
import { Button, FormError, Select } from "@/components/ui";
import { saveAgents, saveAutomations, type AgentState } from "@/lib/actions/agents";
import type { AgentSettings } from "@/lib/agents/rules";

const Ok = ({ s }: { s: AgentState }) => (s?.ok ? <p role="status" className="text-sm text-muted">{s.ok}</p> : null);
function Toggle({ name, title, children, checked, onChange }: { name: string; title: string; children: React.ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (<label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-line p-4">
    <span><span className="block font-medium">{title}</span><span className="mt-0.5 block text-sm text-muted">{children}</span></span>
    <span className="relative mt-0.5 shrink-0"><input type="checkbox" name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" role="switch" />
      <span aria-hidden className="block h-5 w-9 rounded-full bg-line transition-colors peer-checked:bg-fg peer-focus-visible:ring-2 peer-focus-visible:ring-fg" />
      <span aria-hidden className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-bg transition-transform peer-checked:translate-x-4" /></span></label>);
}

export function AgentsForm({ initial, isAdmin }: { initial: AgentSettings; isAdmin: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveAgents, undefined);
  const [v, setV] = useState({ triage_enabled: initial.triage_enabled, qualify_enabled: initial.qualify_enabled, draft_enabled: initial.draft_enabled });
  const set = (k: keyof typeof v) => (x: boolean) => setV({ ...v, [k]: x });
  return (<form action={action} className="space-y-3"><fieldset disabled={!isAdmin} className="space-y-3">
    <Toggle name="triage_enabled" title={t("Triage agent")} checked={v.triage_enabled} onChange={set("triage_enabled")}><Tr s="Reads every new message, writes a short summary, sorts it (question, quote, booking, complaint, spam…) and spots urgent requests. Automations use its verdict." /></Toggle>
    <Toggle name="qualify_enabled" title={t("Lead qualifier")} checked={v.qualify_enabled} onChange={set("qualify_enabled")}><Tr s="Scores each new inquiry 0–100 against your services and suggests the next step, so hot leads rise to the top." /></Toggle>
    <Toggle name="draft_enabled" title={t("Reply drafter")} checked={v.draft_enabled} onChange={set("draft_enabled")}><Tr s="Prepares a reply from your knowledge base, offering real free times when the customer wants to come in. The draft waits in the conversation: you review, edit and send it." /></Toggle>
  </fieldset>
    {isAdmin && <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={pending}>{pending ? t("Saving…") : t("Save agents")}</Button><FormError message={state?.error} /><Ok s={state} /></div>}</form>);
}

export function AutomationsForm({ initial, isAdmin, members, triageOn }: { initial: AgentSettings; isAdmin: boolean; members: { id: string; name: string }[]; triageOn: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveAutomations, undefined);
  const [v, setV] = useState({ spam_auto_close: initial.spam_auto_close, urgent_task: initial.urgent_task, hot_lead_task: initial.hot_lead_task });
  const set = (k: keyof typeof v) => (x: boolean) => setV({ ...v, [k]: x });
  const num = "h-8 w-20 rounded-md border border-line bg-bg px-2 text-sm";
  return (<form action={action} className="space-y-3"><fieldset disabled={!isAdmin} className="space-y-3">
    {!triageOn && <p className="rounded-md border border-line p-3 text-sm text-muted"><Tr s="The spam and urgent rules need the Triage agent. Turn it on in AI Agents." /></p>}
    <div className="rounded-lg border border-line p-4"><p className="font-medium"><Tr s="When a new conversation arrives" /></p>
      <label className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted"><Tr s="Assign it to" />{" "}<Select name="assign_new_to" defaultValue={initial.assign_new_to ?? ""} className="h-8"><option value="">nobody (leave unassigned)</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></label></div>
    <Toggle name="spam_auto_close" title={t("Close spam automatically")} checked={v.spam_auto_close} onChange={set("spam_auto_close")}><Tr s="Junk mail and sales pitches are closed and their lead marked lost. No draft is written for them." /></Toggle>
    <Toggle name="urgent_task" title={t("Flag urgent requests")} checked={v.urgent_task} onChange={set("urgent_task")}><Tr s="Sets the lead to high priority and creates a task to reply. Due in" />{" "}<input type="number" name="urgent_task_hours" min={1} max={168} defaultValue={initial.urgent_task_hours} className={`${num} mx-1.5`} aria-label={t("Hours until the urgent task is due")} /><Tr s="hours." /></Toggle>
    <Toggle name="hot_lead_task" title={t("Follow up hot leads")} checked={v.hot_lead_task} onChange={set("hot_lead_task")}><Tr s="When the Lead qualifier scores a new lead at" />{" "}<input type="number" name="hot_lead_score" min={1} max={100} defaultValue={initial.hot_lead_score} className={`${num} mx-1.5`} aria-label={t("Minimum score")} /><Tr s="or more, create a follow-up task for tomorrow." /></Toggle>
  </fieldset>
    {isAdmin && <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={pending}>{pending ? t("Saving…") : t("Save automations")}</Button><FormError message={state?.error} /><Ok s={state} /></div>}</form>);
}
