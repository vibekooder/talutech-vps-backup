import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, makeT, type Locale } from "./index";
/** Cookie first, then the browser's language, then Estonian. */
export const getLocale = cache(async (): Promise<Locale> => {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(c)) return c;
  const al = (await headers()).get("accept-language") ?? "";
  if (/^\s*en\b/i.test(al) && !/\bet\b/i.test(al)) return "en";
  return DEFAULT_LOCALE;
});
export const getT = cache(async () => makeT(await getLocale()));
/** `export const generateMetadata = titled("Leads")` gives a translated page title. */
export const titled = (title: string) => async () => ({ title: (await getT())(title) });
