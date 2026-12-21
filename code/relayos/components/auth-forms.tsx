"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Button, Field, FormError } from "@/components/ui";
import { useT } from "@/components/i18n";
import { requestPasswordReset, signIn, signInWithGoogle, signUp, updatePassword } from "@/lib/actions/auth";

export function LoginForm({ google = false, next, email }: { google?: boolean; next?: string; email?: string }) {
  const [state, action, pending] = useActionState(signIn, undefined); const t = useT();
  return (<div className="space-y-4">
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}<Field label={t("Email")} id="email" type="email" autoComplete="email" required defaultValue={email} />
      <Field label={t("Password")} id="password" type="password" autoComplete="current-password" required />
      <FormError message={state?.error} />
      <Button type="submit" className="w-full" disabled={pending}>{pending ? t("Signing in…") : t("Sign in")}</Button>
    </form>
    {google && <form action={signInWithGoogle}><Button variant="outline" type="submit" className="w-full">{t("Continue with Google")}</Button></form>}
    <div className="flex justify-between text-sm text-muted"><Link href="/forgot-password" className="hover:text-fg">{t("Forgot password?")}</Link><Link href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} className="hover:text-fg">{t("Create account")}</Link></div>
  </div>);
}
export function SignupForm({ google = false, next, email }: { google?: boolean; next?: string; email?: string }) {
  const [state, action, pending] = useActionState(signUp, undefined); const t = useT();
  return (<div className="space-y-4">
    <form action={action} className="space-y-4">
      <Field label={t("Full name")} id="fullName" autoComplete="name" required />
      {next && <input type="hidden" name="next" value={next} />}<Field label={t("Work email")} id="email" type="email" autoComplete="email" required defaultValue={email} />
      <Field label={t("Password")} id="password" type="password" autoComplete="new-password" minLength={10} required />
      <FormError message={state?.error} />
      <Button type="submit" className="w-full" disabled={pending}>{pending ? t("Creating account…") : t("Create account")}</Button>
      <p className="text-xs text-muted">{t("By creating an account you agree to the")} <Link href="/terms" className="underline">{t("Terms")}</Link> {t("and")} <Link href="/privacy" className="underline">{t("Privacy policy")}</Link>.</p>
    </form>
    {google && <form action={signInWithGoogle}><Button variant="outline" type="submit" className="w-full">{t("Continue with Google")}</Button></form>}
    <p className="text-sm text-muted">{t("Already have an account?")} <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="text-fg underline">{t("Sign in")}</Link></p>
  </div>);
}
export function ForgotForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined); const t = useT();
  return (<form action={action} className="space-y-4">
    <Field label={t("Email")} id="email" type="email" autoComplete="email" required />
    <FormError message={state?.error} />
    <Button type="submit" className="w-full" disabled={pending}>{pending ? t("Sending…") : t("Send reset link")}</Button>
    <p className="text-sm text-muted"><Link href="/login" className="hover:text-fg">{t("Back to sign in")}</Link></p>
  </form>);
}
export function ResetForm() {
  const [state, action, pending] = useActionState(updatePassword, undefined); const t = useT();
  return (<form action={action} className="space-y-4">
    <Field label={t("New password")} id="password" type="password" autoComplete="new-password" minLength={10} required />
    <FormError message={state?.error} />
    <Button type="submit" className="w-full" disabled={pending}>{pending ? t("Saving…") : t("Save new password")}</Button>
  </form>);
}
