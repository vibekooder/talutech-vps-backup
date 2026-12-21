import { getT } from "@/lib/i18n/server";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { AuthShell } from "@/components/ui";
import { ResetForm } from "@/components/auth-forms";
export const generateMetadata = titled("New password");
export default async function Page() { const t = await getT(); return (<AuthShell title={t("Choose a new password")}><ResetForm /></AuthShell>); }
