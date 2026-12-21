import { getT } from "@/lib/i18n/server";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell, Button } from "@/components/ui";
import { AcceptInviteForm } from "@/components/team";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/lib/actions/auth";
import { label } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
export const generateMetadata = titled("Invitation");
export const dynamic = "force-dynamic";

type Preview = { workspace_name: string; role: string; email: string; inviter: string | null; expires_at: string; state: "open" | "accepted" | "expired" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient(); const t = await getT();
  const valid = /^[0-9a-f-]{36}$/i.test(token);
  const { data } = valid ? await supabase.rpc("invitation_preview", { p_token: token }) : { data: null };
  const inv = ((data as Preview[] | null) ?? [])[0];
  if (!inv) return (<AuthShell title={t("Invitation not found")} subtitle={t("The link is wrong or the invitation was cancelled. Ask for a new one.")}><Link href="/login" className="text-sm underline">{t("Go to sign in")}</Link></AuthShell>);
  if (inv.state !== "open") return (<AuthShell title={t(inv.state === "expired" ? "Invitation expired" : "Invitation already used")} subtitle={inv.state === "expired" ? t("Ask {name} for a new invitation.", { name: inv.inviter ?? t("the workspace owner") }) : t("Sign in to open the workspace.")}><Link href="/dashboard" className="text-sm underline">{t("Go to RelayOS")}</Link></AuthShell>);

  const { data: { user } } = await supabase.auth.getUser();
  const here = `/invite/${token}`; const q = new URLSearchParams({ next: here, email: inv.email });
  const intro = t("{who} invited you to join {ws} as {role}.", { who: inv.inviter ?? t("Someone"), ws: inv.workspace_name, role: t(label(inv.role)).toLowerCase() });
  const sameEmail = user?.email?.toLowerCase() === inv.email;
  return (<AuthShell title={t("Join {ws}", { ws: inv.workspace_name })} subtitle={intro}>
    <div className="space-y-4 text-sm">
      <p className="text-muted">{t("For")} <span className="font-medium text-fg">{inv.email}</span> · {t("valid until {d}", { d: fmtDate(inv.expires_at) })}</p>
      {!user ? (<div className="space-y-2">
        <Link href={`/signup?${q}`} className="flex h-9 w-full items-center justify-center rounded-md bg-fg px-4 font-medium text-bg">{t("Create account")}</Link>
        <Link href={`/login?${q}`} className="flex h-9 w-full items-center justify-center rounded-md border border-line px-4 hover:bg-surface">{t("I already have an account")}</Link></div>)
        : sameEmail ? <AcceptInviteForm token={token} />
        : (<div className="space-y-3"><p>{t("You are signed in as {a}, but this invitation is for {b}.", { a: user.email ?? "", b: inv.email })}</p>
          <form action={signOut}><input type="hidden" name="next" value={`/login?${q}`} /><Button variant="outline" type="submit" className="w-full">{t("Sign out and switch account")}</Button></form></div>)}
    </div></AuthShell>);
}
