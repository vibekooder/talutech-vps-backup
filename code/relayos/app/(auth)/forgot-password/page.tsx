import { getT } from "@/lib/i18n/server";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { AuthShell } from "@/components/ui";
import { ForgotForm } from "@/components/auth-forms";
export const generateMetadata = titled("Reset password");
export default async function Page() { const t = await getT(); return (<AuthShell title={t("Reset your password")} subtitle={t("We will email you a reset link.")}><ForgotForm /></AuthShell>); }
