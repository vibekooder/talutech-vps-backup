import type { ButtonHTMLAttributes, InputHTMLAttributes } from "react";
const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");
export function Button({ variant = "primary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "ghost" }) {
  return <button {...p} className={cx("inline-flex h-9 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
    variant === "primary" && "bg-fg text-bg hover:opacity-90", variant === "outline" && "border border-line bg-bg hover:bg-surface", variant === "ghost" && "text-muted hover:text-fg", className)} />;
}
export function Field({ label, id, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; id: string }) {
  return (<div className="space-y-1.5"><label htmlFor={id} className="text-sm font-medium">{label}</label>
    <input id={id} name={id} {...p} className="h-9 w-full rounded-md border border-line bg-bg px-3 text-sm placeholder:text-muted" /></div>);
}
export { FormError } from "@/components/i18n-bits";
import { AuthFooter } from "@/components/i18n-bits";
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (<main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-surface px-4 py-10">
    <a href="/" className="font-semibold tracking-tight">RelayOS</a>
    <div className="w-full max-w-sm space-y-6 rounded-xl border border-line bg-bg p-7">
    <div><h1 className="text-xl font-semibold tracking-tight">{title}</h1>{subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}</div>{children}</div>
    <AuthFooter /></main>);
}

import type { SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
export function Select({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx("h-9 rounded-md border border-line bg-bg px-2.5 text-sm", className)} />;
}
export function Textarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx("w-full rounded-md border border-line bg-bg px-3 py-2 text-sm placeholder:text-muted", className)} />;
}
export function Badge({ children, tone }: { children: React.ReactNode; tone?: "good" | "muted" | "warn" }) {
  return <span className={cx("inline-flex items-center rounded-full border px-2 py-0.5 text-xs", tone === "good" ? "border-transparent bg-accent text-accent-fg" : tone === "warn" ? "border-line text-fg" : "border-line text-muted")}>{children}</span>;
}
export function PageHeader({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (<header className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div>{action}</header>);
}
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (<div className="rounded-lg border border-dashed border-line bg-surface p-8 text-center"><p className="font-medium">{title}</p>{children && <p className="mx-auto mt-1 max-w-prose text-sm text-muted">{children}</p>}</div>);
}
export const statusTone = (s: string) => (s === "won" || s === "done" ? "good" : s === "new" || s === "open" ? "warn" : "muted") as "good" | "warn" | "muted";
