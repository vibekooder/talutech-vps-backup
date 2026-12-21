import { getT } from "@/lib/i18n/server";
import Link from "next/link";
export default async function NotFound() {
  const t = await getT();
  return (<main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-6">
    <p className="text-sm text-muted">404</p><h1 className="text-2xl font-semibold tracking-tight">{t("Page not found")}</h1>
    <p className="text-sm text-muted">{t("The page you were looking for does not exist or was moved.")}</p>
    <div className="flex gap-3"><Link href="/dashboard" className="rounded-md bg-fg px-4 py-2 text-sm font-medium text-bg">{t("Go to dashboard")}</Link><Link href="/" className="rounded-md border border-line px-4 py-2 text-sm">{t("Home")}</Link></div></main>);
}
