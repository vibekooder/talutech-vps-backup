"use client";
import { useActionState } from "react";
import { Button, Field, FormError, Select } from "@/components/ui";
import { useT } from "@/components/i18n";
import { createLead } from "@/lib/actions/crm";
import { LEAD_PRIORITIES, label } from "@/lib/constants";
export function NewLeadForm() {
  const [state, action, pending] = useActionState(createLead, undefined); const t = useT();
  return (<form action={action} className="grid gap-4 rounded-lg border border-line bg-surface p-5 sm:grid-cols-2">
    <div className="sm:col-span-2"><Field label={t("Lead title")} id="title" placeholder={t("Brake pads replacement quote")} required maxLength={200} /></div>
    <Field label={t("Contact name")} id="name" autoComplete="off" maxLength={120} /><Field label={t("Contact email")} id="email" type="email" autoComplete="off" />
    <Field label={t("Phone")} id="phone" autoComplete="off" maxLength={40} /><Field label={t("Source")} id="source" placeholder={t("referral, phone, event…")} maxLength={40} />
    <div className="space-y-1.5"><label htmlFor="priority" className="text-sm font-medium">{t("Priority")}</label>
      <Select id="priority" name="priority" defaultValue="medium" className="w-full">{LEAD_PRIORITIES.map((p) => <option key={p} value={p}>{t(label(p))}</option>)}</Select></div>
    <Field label={t("Tags (comma separated)")} id="tags" placeholder={t("vip, tyres")} />
    <div className="space-y-2 sm:col-span-2"><FormError message={state?.error} /><Button type="submit" disabled={pending}>{pending ? t("Creating…") : t("Create lead")}</Button></div>
  </form>);
}
