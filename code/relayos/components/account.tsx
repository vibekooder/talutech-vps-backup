"use client";
import { useT } from "@/components/i18n";
import { useActionState } from "react";
import { Button, Field, FormError } from "@/components/ui";
import { changePassword, deleteAccount, deleteWorkspace, updateProfile, type AccountState } from "@/lib/actions/account";

const Ok = ({ s }: { s: AccountState }) => (s?.ok ? <p role="status" className="text-sm text-muted">{s.ok}</p> : null);

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const t = useT();
  const [s, action, pending] = useActionState(updateProfile, undefined);
  return (<form action={action} className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2"><Field label={t("Your name")} id="fullName" defaultValue={name} required autoComplete="name" /><Field label={t("Email")} id="email-ro" defaultValue={email} disabled /></div>
    <FormError message={s?.error} /><Ok s={s} /><Button type="submit" disabled={pending}>{pending ? t("Saving…") : t("Save")}</Button></form>);
}

export function PasswordForm() {
  const t = useT();
  const [s, action, pending] = useActionState(changePassword, undefined);
  return (<form action={action} className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2"><Field label={t("New password")} id="password" type="password" minLength={10} required autoComplete="new-password" /><Field label={t("Repeat it")} id="confirm" type="password" minLength={10} required autoComplete="new-password" /></div>
    <FormError message={s?.error} /><Ok s={s} /><Button variant="outline" type="submit" disabled={pending}>{pending ? t("Changing…") : t("Change password")}</Button></form>);
}

function Danger({ title, text, confirmLabel, placeholder, action, button }: { title: string; text: string; confirmLabel: string; placeholder: string; action: (s: AccountState, fd: FormData) => Promise<AccountState>; button: string }) {
  const t = useT();
  const [s, act, pending] = useActionState(action, undefined);
  return (<details className="rounded-lg border border-danger p-4"><summary className="cursor-pointer text-sm font-medium text-danger">{title}</summary>
    <form action={act} className="mt-3 space-y-3"><p className="text-sm text-muted">{text}</p>
      <Field label={confirmLabel} id="confirm" placeholder={placeholder} required autoComplete="off" />
      <FormError message={s?.error} />
      <Button type="submit" disabled={pending} className="bg-danger text-white hover:opacity-90">{pending ? t("Deleting…") : button}</Button></form></details>);
}
export function DeleteWorkspace({ name }: { name: string }) {
  const t = useT();
  return <Danger title={t("Delete this workspace")} action={deleteWorkspace} button={t("Delete workspace forever")}
    text={t("Deletes {name} with all leads, customers, conversations, emails, tasks, appointments and settings. This cannot be undone. Export your data first if you need it.", { name })} confirmLabel={t("Type the workspace name ({name})", { name })} placeholder={name} />;
}
export function DeleteAccount() {
  const t = useT();
  return <Danger title={t("Delete my account")} action={deleteAccount} button={t("Delete my account forever")}
    text={t("Deletes your login and profile, and every workspace where you are the only member. Shared workspaces stay with your team. This cannot be undone.")} confirmLabel={t("Type DELETE to confirm")} placeholder="DELETE" />;
}
