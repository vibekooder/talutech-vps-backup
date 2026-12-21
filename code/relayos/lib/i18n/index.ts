// Tiny i18n: the English text is the key. Estonian comes from the dictionary; anything missing falls back to English.
// Keys with {placeholders} also translate finished English sentences (e.g. server messages): "{email} is already in this workspace."
import { et } from "./et";
export const LOCALES = ["et", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "et";
export const LOCALE_COOKIE = "relayos_lang";
export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);
export type Vars = Record<string, string | number>;
export type T = (s: string, vars?: Vars) => string;
const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
let patterns: { re: RegExp; names: string[]; to: string }[] | null = null;
function fromPattern(s: string): string | undefined {
  patterns ??= Object.entries(et).filter(([k]) => /\{\w+\}/.test(k)).map(([k, to]) => {
    const names: string[] = [];
    const re = new RegExp("^" + k.split(/(\{\w+\})/).map((part) => { const m = /^\{(\w+)\}$/.exec(part); if (m) { names.push(m[1]); return "([\\s\\S]+?)"; } return esc(part); }).join("") + "$");
    return { re, names, to };
  });
  for (const p of patterns) {
    const m = p.re.exec(s);
    if (m) return fill(p.to, Object.fromEntries(p.names.map((n, i) => [n, et[m[i + 1]] ?? m[i + 1]])));
  }
  return undefined;
}
export function makeT(locale: Locale): T {
  if (locale !== "et") return (s, vars) => fill(s, vars);
  return (s, vars) => (vars ? fill(et[s] ?? s, vars) : et[s] ?? fromPattern(s) ?? s);
}
/** BCP 47 tag for Intl formatting. */
export const intlLocale = (l: Locale) => (l === "et" ? "et-EE" : "en-GB");
