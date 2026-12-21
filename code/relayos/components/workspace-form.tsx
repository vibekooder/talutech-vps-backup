"use client";
import { useActionState } from "react";
import { Button, Field, FormError } from "@/components/ui";
import { useT } from "@/components/i18n";
import { createWorkspace } from "@/lib/actions/workspace";
import { createDemoWorkspace } from "@/lib/actions/demo";
export function WorkspaceForm() {
  const [state, action, pending] = useActionState(createWorkspace, undefined); const t = useT();
  return (<form action={action} className="space-y-4">
    <Field label={t("Business name")} id="name" placeholder={t("Acme Studio")} required minLength={2} maxLength={80} />
    <FormError message={state?.error} />
    <Button type="submit" className="w-full" disabled={pending}>{pending ? t("Creating…") : t("Create workspace")}</Button>
  </form>);
}

export function DemoWorkspaceButton() {
  const [state, action, pending] = useActionState(createDemoWorkspace, undefined); const t = useT();
  return (<form action={action} className="space-y-2 rounded-lg border border-line bg-surface p-4">
    <p className="text-sm font-medium">{t("Just looking around?")}</p>
    <p className="text-sm text-muted">{t("Open a demo workspace with a sample car repair shop: inquiries, AI drafts, bookings and tasks. All data is made up and nothing is sent.")}</p>
    <FormError message={state?.error} />
    <Button type="submit" variant="outline" className="w-full" disabled={pending}>{pending ? t("Creating the demo…") : t("Open the demo")}</Button>
  </form>);
}
