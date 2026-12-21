import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { brand } from "@/lib/brand";
const PROTECTED = ["/dashboard", "/onboarding", "/reset-password"];
const GUEST_ONLY = ["/login", "/signup", "/forgot-password"];
export async function middleware(req: NextRequest) {
  const { res, user } = await updateSession(req);
  const p = req.nextUrl.pathname;
  const go = (to: string) => {
    // Build redirects from the configured public URL: behind a reverse proxy the request host is 127.0.0.1
    const r = NextResponse.redirect(new URL(to, brand.siteUrl)); res.cookies.getAll().forEach((c) => r.cookies.set(c)); return r;
  };
  if (!user && PROTECTED.some((x) => p === x || p.startsWith(x + "/"))) return go("/login");
  if (user && GUEST_ONLY.includes(p)) { const n = req.nextUrl.searchParams.get("next") ?? ""; return go(/^\/invite\/[0-9a-f-]{36}$/.test(n) ? n : "/dashboard"); }
  return res;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"] };
