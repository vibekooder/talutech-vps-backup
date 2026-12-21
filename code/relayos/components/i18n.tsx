"use client";
import { createContext, useContext, useMemo, useTransition } from "react";
import { makeT, type Locale } from "@/lib/i18n";
import { setLocale } from "@/lib/actions/locale";
const Ctx = createContext<Locale>("et");
export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <Ctx.Provider value={locale}>{children}</Ctx.Provider>;
}
export const useLocale = () => useContext(Ctx);
export function useT() { const l = useContext(Ctx); return useMemo(() => makeT(l), [l]); }
/** Compact ET | EN switch. */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const current = useLocale(); const [pending, start] = useTransition();
  return (<div className={`inline-flex rounded-md border border-line p-0.5 text-xs ${className}`} role="group" aria-label="Language / Keel">{(["et", "en"] as const).map((l) => (
    <button key={l} type="button" disabled={pending} aria-pressed={l === current} onClick={() => start(() => setLocale(l))}
      className={`rounded px-2 py-0.5 uppercase ${l === current ? "bg-fg text-bg" : "text-muted hover:text-fg"}`}>{l}</button>))}</div>);
}
