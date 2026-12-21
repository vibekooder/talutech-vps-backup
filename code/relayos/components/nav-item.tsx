"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export function NavItem({ href, label, children, count, countLabel = "open" }: { href: string; label: string; children: React.ReactNode; count?: number; countLabel?: string }) {
  const path = usePathname(); const on = path === href || path.startsWith(href + "/");
  return (<Link href={href} aria-current={on ? "page" : undefined} className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm ${on ? "bg-bg font-medium shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:bg-line/50 hover:text-fg"}`}>
    {children}{label}{count ? <span className="ml-auto min-w-5 rounded-full bg-fg px-1.5 text-center text-[11px] font-medium leading-5 text-bg tabular-nums" aria-label={`${count} ${countLabel}`}>{count > 99 ? "99+" : count}</span> : on && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" />}</Link>);
}
