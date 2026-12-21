"use client";
import { useT } from "@/components/i18n";
import { Tr } from "@/components/i18n-bits";
import { useActionState, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, Field, FormError, Select } from "@/components/ui";
import { acceptInvitation, inviteMember, type InviteState } from "@/lib/actions/team";

export function CopyButton({ text, label = "Copy link" }: { text: string; label?: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  return (<button type="button" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"
    onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
    {done ? <Check size={14} /> : <Copy size={14} />}{done ? t("Copied") : t(label)}</button>);
}

export function InviteForm({ canInviteAdmin }: { canInviteAdmin: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMember, undefined);
  return (<div className="space-y-3 rounded-lg border border-line p-4">
    <form action={action} className="flex flex-wrap items-end gap-3">
      <div className="min-w-56 flex-1"><Field label={t("Invite by email")} id="email" type="email" placeholder={t("colleague@company.ee")} required autoComplete="off" /></div>
      <label className="text-sm"><span className="mb-1.5 block font-medium"><Tr s="Role" /></span>
        <Select name="role" defaultValue="member">{canInviteAdmin && <option value="admin">{t("Admin")}</option>}<option value="member">{t("Member")}</option><option value="viewer">{t("Viewer")}</option></Select></label>
      <Button type="submit" disabled={pending}>{pending ? t("Inviting…") : t("Send invite")}</Button>
    </form>
    <p className="text-xs text-muted"><Tr s="Admin: everything except billing and roles. Member: works with leads, inbox and tasks. Viewer: can only look." /></p>
    <FormError message={state?.error} />
    {state?.ok && <div className="space-y-2 rounded-md bg-surface p-3 text-sm" role="status">
      <p>{state.ok}</p>{state.warning && <p className="text-muted">{state.warning}</p>}
      {state.link && <div className="flex flex-wrap items-center gap-3"><code className="min-w-0 flex-1 truncate rounded border border-line bg-bg px-2 py-1 text-xs">{state.link}</code><CopyButton text={state.link} /></div>}</div>}
  </div>);
}

export function AcceptInviteForm({ token }: { token: string }) {
  const t = useT();
  const [state, action, pending] = useActionState<InviteState, FormData>(acceptInvitation, undefined);
  return (<form action={action} className="space-y-3"><input type="hidden" name="token" value={token} />
    <FormError message={state?.error} />
    <Button type="submit" className="w-full" disabled={pending}>{pending ? t("Joining…") : t("Accept and join")}</Button></form>);
}
