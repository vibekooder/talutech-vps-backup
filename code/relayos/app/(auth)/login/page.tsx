import { getT } from "@/lib/i18n/server";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { AuthShell } from "@/components/ui";
import { LoginForm } from "@/components/auth-forms";
import { googleEnabled } from "@/lib/auth-providers";
export const generateMetadata = titled("Sign in");
const NOTICES: Record<string, string> = { "check-email": "Check your inbox to verify your email, then sign in.", "reset-sent": "If that email has an account, a reset link is on its way.", "oauth-error": "Google sign-in failed. Try again.", "auth-error": "That link is invalid or expired.", "account-deleted": "Your account was deleted. Thank you for using RelayOS." };
export default async function Page({ searchParams }: { searchParams: Promise<{ notice?: string; next?: string; email?: string }> }) {
  const sp = await searchParams; const { notice } = sp; const t = await getT();
  const next = sp.next && /^\/invite\/[0-9a-f-]{36}$/.test(sp.next) ? sp.next : undefined;
  return (<AuthShell title={t("Sign in")} subtitle={t(notice && NOTICES[notice] ? NOTICES[notice] : next ? "Sign in to accept your invitation." : "Welcome back.")}><LoginForm google={await googleEnabled()} next={next} email={next ? sp.email : undefined} /></AuthShell>);
}
