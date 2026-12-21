import "server-only";
/** Which sign-in providers are switched on in Supabase (cached 5 min). Hides buttons that would only fail. */
export async function googleEnabled(): Promise<boolean> {
  try {
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! }, next: { revalidate: 300 } });
    if (!r.ok) return false;
    return Boolean(((await r.json()) as { external?: { google?: boolean } }).external?.google);
  } catch { return false; }
}
