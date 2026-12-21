import { getT } from "@/lib/i18n/server";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { AuthShell } from "@/components/ui";
import { SignupForm } from "@/components/auth-forms";
import { googleEnabled } from "@/lib/auth-providers";
export const generateMetadata = titled("Create account");
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; email?: string }> }) {
  const sp = await searchParams; const t = await getT(); const next = sp.next && /^\/invite\/[0-9a-f-]{36}$/.test(sp.next) ? sp.next : undefined;
  return (<AuthShell title={t("Create your account")} subtitle={t(next ? "Create an account with the invited email address." : "Free plan, no card required.")}><SignupForm google={await googleEnabled()} next={next} email={next ? sp.email : undefined} /></AuthShell>);
}
