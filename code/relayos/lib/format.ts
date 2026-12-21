// One display time zone for server and browser: the server runs in UTC, the business does not.
export const APP_TIMEZONE = process.env.NEXT_PUBLIC_TIMEZONE || "Europe/Tallinn";
// Numeric dates (19.12.2026, 20:47) read naturally in Estonian and are unambiguous in English too.
const num = { day: "2-digit", month: "2-digit", year: "numeric", timeZone: APP_TIMEZONE } as const;
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString("et-EE", { ...num, hour: "2-digit", minute: "2-digit" });
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("et-EE", num);
/** "just now", "5 min ago", "3 h ago", "yesterday", else the date. Pass t to translate. */
export function fmtRelative(iso: string, now = Date.now(), t: (s: string, v?: Record<string, string | number>) => string = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k]))): string {
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 60) return t("just now");
  if (s < 3600) return t("{n} min ago", { n: Math.floor(s / 60) });
  if (s < 86400) return t("{n} h ago", { n: Math.floor(s / 3600) });
  if (s < 172800) return t("yesterday");
  return fmtDate(iso);
}
export function escapeLike(s: string) { return s.replace(/[\\%_]/g, (c) => "\\" + c); }
