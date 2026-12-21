import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { brand } from "@/lib/brand";
import { I18nProvider } from "@/components/i18n";
import { getLocale, getT } from "@/lib/i18n/server";
import "./globals.css";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: { default: brand.name, template: `%s · ${brand.name}` }, description: t(brand.tagline) };
}
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (<html lang={locale} className={GeistSans.variable}><body className="font-sans antialiased"><I18nProvider locale={locale}>{children}</I18nProvider></body></html>);
}
