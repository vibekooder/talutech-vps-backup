"use client";
import { useT, LanguageSwitch } from "@/components/i18n";
/** Shows a server message in the reader's language (messages are English keys). */
export function FormError({ message }: { message?: string }) {
  const t = useT();
  return message ? <p role="alert" className="text-sm text-danger">{t(message)}</p> : null;
}
export function Tr({ s, vars }: { s: string; vars?: Record<string, string | number> }) { const t = useT(); return <>{t(s, vars)}</>; }
export function AuthFooter() {
  const t = useT();
  return (<nav className="flex items-center gap-4 text-xs text-muted"><a href="/privacy" className="hover:text-fg">{t("Privacy")}</a><a href="/terms" className="hover:text-fg">{t("Terms")}</a><LanguageSwitch /></nav>);
}
