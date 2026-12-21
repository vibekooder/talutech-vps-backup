"use client";
import { useState } from "react";
import { Button, Field, FormError, Textarea } from "@/components/ui";
import { useT } from "@/components/i18n";
export function PublicInquiryForm({ formKey }: { formKey: string }) {
  const [state, setState] = useState<"idle" | "sending" | "done">("idle"); const [error, setError] = useState<string>(); const t = useT();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setState("sending"); setError(undefined);
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const res = await fetch(`/api/intake/${formKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (res.ok) return setState("done");
      setError(((await res.json()) as { error?: string }).error ?? "Something went wrong."); setState("idle");
    } catch { setError("Network error. Try again."); setState("idle"); }
  }
  if (state === "done") return <p role="status" className="text-sm">{t("Thanks. Your message was sent and we will get back to you.")}</p>;
  return (<form onSubmit={submit} className="space-y-4">
    <Field label={t("Name")} id="name" autoComplete="name" required maxLength={120} /><Field label={t("Email")} id="email" type="email" autoComplete="email" required />
    <Field label={t("Phone (optional)")} id="phone" type="tel" autoComplete="tel" maxLength={40} />
    <div className="space-y-1.5"><label htmlFor="message" className="text-sm font-medium">{t("Message")}</label><Textarea id="message" name="message" rows={5} required maxLength={5000} /></div>
    <div aria-hidden="true" className="absolute left-[-9999px]"><input name="website" tabIndex={-1} autoComplete="off" /></div>
    <FormError message={error} /><Button type="submit" className="w-full" disabled={state === "sending"}>{state === "sending" ? t("Sending…") : t("Send message")}</Button></form>);
}
