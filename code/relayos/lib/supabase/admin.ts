import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Service-role client: bypasses RLS. Use only after the caller's permissions were checked, or in trusted background jobs. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let admin: SupabaseClient<any> | null = null; // no generated types: rows are untyped, not `never`
export const adminConfigured = () => Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set on the server.");
  admin ??= createClient<any>(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}
