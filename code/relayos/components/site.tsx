import Link from "next/link";
import { brand, legal } from "@/lib/brand";
import { getT } from "@/lib/i18n/server";
import { LanguageSwitch } from "@/components/i18n";
export async function SiteHeader() {
  const t = await getT();
  return (<header className="border-b border-line"><div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
    <Link href="/" className="font-semibold tracking-tight">{brand.name}</Link>
    <nav className="flex items-center gap-1 text-sm"><a href="/#features" className="hidden rounded-md px-3 py-1.5 text-muted hover:text-fg sm:block">{t("Features")}</a><a href="/#pricing" className="hidden rounded-md px-3 py-1.5 text-muted hover:text-fg sm:block">{t("Pricing")}</a>
      <Link href="/login" className="rounded-md px-3 py-1.5 text-muted hover:text-fg">{t("Sign in")}</Link><Link href="/signup" className="rounded-md bg-fg px-3 py-1.5 font-medium text-bg">{t("Start free")}</Link></nav></div></header>);
}
export async function SiteFooter() {
  const t = await getT();
  return (<footer className="border-t border-line"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-muted">
    <p>© {new Date().getFullYear()} {legal.entity}{legal.registryCode && ` · ${t("reg.")} ${legal.registryCode}`} · <a href={`mailto:${legal.email}`} className="hover:text-fg">{legal.email}</a></p>
    <nav className="flex items-center gap-4"><Link href="/privacy" className="hover:text-fg">{t("Privacy")}</Link><Link href="/terms" className="hover:text-fg">{t("Terms")}</Link><LanguageSwitch /></nav></div></footer>);
}
export async function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  const t = await getT();
  return (<><SiteHeader /><main className="mx-auto max-w-2xl px-6 py-12"><h1 className="text-3xl font-semibold tracking-tight">{title}</h1><p className="mt-2 text-sm text-muted">{t("Last updated {d}", { d: legal.updated })}</p>
    <div className="mt-8 space-y-4 text-[15px] leading-7 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_a]:underline">{children}</div></main><SiteFooter /></>);
}
