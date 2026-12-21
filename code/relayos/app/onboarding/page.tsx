import { getT } from "@/lib/i18n/server";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/ui";
import { DemoWorkspaceButton, WorkspaceForm } from "@/components/workspace-form";
import { createClient } from "@/lib/supabase/server";
import { label } from "@/lib/constants";
export const generateMetadata = titled("Create workspace");
type MyInvite = { token: string; workspace_name: string; role: string; inviter: string | null };
export default async function Page() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_invitations");
  const invites = (data as MyInvite[] | null) ?? []; const t = await getT();
  return (<AuthShell title={t(invites.length ? "You have an invitation" : "Create your workspace")} subtitle={t(invites.length ? "Join your team, or start a workspace of your own." : "A workspace holds your leads, conversations and team.")}>
    {invites.length > 0 && <ul className="mb-6 space-y-2">{invites.map((i) => (<li key={i.token}>
      <Link href={`/invite/${i.token}`} className="flex items-center justify-between gap-3 rounded-lg border border-line px-4 py-3 text-sm hover:bg-surface">
        <span className="min-w-0"><span className="block truncate font-medium">{i.workspace_name}</span><span className="text-muted">{t(label(i.role))} · {t("from {name}", { name: i.inviter ?? t("a colleague") })}</span></span><span className="shrink-0 font-medium">{t("Join")} →</span></Link></li>))}</ul>}
    {invites.length > 0 && <p className="mb-3 text-sm font-medium">{t("Or create a new workspace")}</p>}
    <WorkspaceForm />
    <div className="mt-6"><DemoWorkspaceButton /></div></AuthShell>);
}
