"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { brand } from "@/lib/brand";
import { emailSchema, firstError, passwordSchema, signInSchema, signUpSchema } from "@/lib/validation";
export type FormState = { error?: string } | undefined;
/** Only same-site paths, never "//host" (open redirect). */
const safeNext = (v: FormDataEntryValue | null) => (typeof v === "string" && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/dashboard");

export async function signUp(_: FormState, fd: FormData): Promise<FormState> {
  const next = safeNext(fd.get("next")); fd.delete("next");
  const parsed = signUpSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { email, password, fullName } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName }, emailRedirectTo: `${brand.siteUrl}/auth/callback?next=${encodeURIComponent(next)}` } });
  if (error) return { error: "We could not create the account. Try a different email or password." };
  redirect("/login?notice=check-email");
}
export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const next = safeNext(fd.get("next")); fd.delete("next");
  const parsed = signInSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Email or password is incorrect, or the email is not verified yet." };
  redirect(next);
}
export async function signInWithGoogle() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${brand.siteUrl}/auth/callback` } });
  if (error || !data.url) redirect("/login?notice=oauth-error");
  redirect(data.url);
}
export async function requestPasswordReset(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = emailSchema.safeParse(fd.get("email"));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${brand.siteUrl}/auth/callback?next=/reset-password` });
  redirect("/login?notice=reset-sent"); // same answer whether or not the account exists
}
export async function updatePassword(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = passwordSchema.safeParse(fd.get("password"));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: "Could not update the password. Request a new reset link." };
  redirect("/dashboard");
}
export async function signOut(fd?: FormData) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const next = fd?.get("next");
  redirect(typeof next === "string" && /^\/login\?next=%2Finvite%2F[0-9a-f-]{36}&email=[^&]*$/.test(next) ? next : "/login");
}
