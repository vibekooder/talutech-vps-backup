import { getT } from "@/lib/i18n/server";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthShell } from "@/components/ui";
import { PublicInquiryForm } from "@/components/public-form";
export const generateMetadata = titled("Contact us");
export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const t = await getT();
  const { key } = await params;
  if (!/^[a-f0-9]{64}$/.test(key)) notFound();
  return (<AuthShell title={t("Contact us")} subtitle={t("Send us a message and we will reply by email.")}><PublicInquiryForm formKey={key} /></AuthShell>);
}
