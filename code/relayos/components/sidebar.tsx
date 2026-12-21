import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n";
import { LanguageSwitch } from "@/components/i18n";
import Link from "next/link";
import { NavItem } from "@/components/nav-item";
import { BarChart3, BookOpen, Bot, CalendarDays, CheckSquare, CreditCard, Inbox, LayoutDashboard, Settings, Users, Zap } from "lucide-react";
import { brand } from "@/lib/brand";
import { signOut } from "@/lib/actions/auth";
import { switchWorkspace } from "@/lib/actions/workspace";
import type { Workspace } from "@/lib/workspace";

type Counts = { inbox?: number; tasks?: number };
const GROUPS: { title?: string; items: { label: string; icon: typeof Inbox; href?: string; count?: keyof Counts }[] }[] = [
  { items: [{ label: "Dashboard", icon: LayoutDashboard, href: "/dashboard" }, { label: "Inbox", icon: Inbox, href: "/inbox", count: "inbox" }, { label: "Leads", icon: Users, href: "/leads" },
    { label: "Tasks", icon: CheckSquare, href: "/tasks", count: "tasks" }, { label: "Calendar", icon: CalendarDays, href: "/calendar" }] },
  { title: "AI", items: [{ label: "AI Agents", icon: Bot, href: "/agents" }, { label: "Automations", icon: Zap, href: "/automations" }, { label: "Knowledge Base", icon: BookOpen, href: "/knowledge" }] },
  { title: "Workspace", items: [{ label: "Settings", icon: Settings, href: "/settings" }, { label: "Analytics", icon: BarChart3, href: "/analytics" }, { label: "Billing", icon: CreditCard, href: "/billing" }] },
];
function Nav({ counts, t }: { counts: Counts; t: T }) {
  return (<nav aria-label="Main" className="space-y-4">{GROUPS.map((g, i) => (<div key={i} className="space-y-0.5">
    {g.title && <p className="px-2.5 pb-1 text-xs font-medium text-muted">{t(g.title)}</p>}
    {g.items.map(({ label, icon: Icon, href, count }) => href ? (
      <NavItem key={label} href={href} label={t(label)} countLabel={t("open")} count={count ? counts[count] : undefined}><Icon size={16} /></NavItem>
    ) : (
      <div key={label} aria-disabled="true" className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-muted opacity-60"><Icon size={16} />{t(label)}<span className="ml-auto rounded-full border border-line px-1.5 text-[10px] leading-4">{t("Soon")}</span></div>
    ))}</div>))}</nav>);
}
function Switcher({ workspaces, current, t }: { workspaces: Workspace[]; current: Workspace; t: T }) {
  return (<details className="group relative"><summary className="flex cursor-pointer list-none items-center gap-2 rounded-md px-2 py-1.5 hover:bg-line/50">
    <span className="grid h-6 w-6 place-items-center rounded-md bg-fg text-xs font-semibold text-bg">{current.name[0]?.toUpperCase()}</span>
    <span className="truncate text-sm font-medium">{current.name}</span></summary>
    <div className="absolute left-0 right-0 z-10 mt-1 rounded-md border border-line bg-bg p-1 shadow-sm">
      {workspaces.map((w) => (<form key={w.id} action={switchWorkspace}><input type="hidden" name="workspaceId" value={w.id} />
        <button className="w-full truncate rounded px-2 py-1.5 text-left text-sm hover:bg-surface">{w.name}{w.id === current.id ? " ✓" : ""}</button></form>))}
      <Link href="/onboarding" className="block rounded px-2 py-1.5 text-sm text-muted hover:bg-surface">{t("New workspace")}</Link>
    </div></details>);
}
export async function Sidebar({ workspaces, current, email, counts = {} }: { workspaces: Workspace[]; current: Workspace; email?: string; counts?: Counts }) {
  const t = await getT();
  const foot = (<div className="space-y-1 border-t border-line pt-3"><p className="truncate px-2 text-xs text-muted">{email}</p>
    <div className="flex items-center justify-between gap-2"><form action={signOut}><button className="rounded-md px-2 py-1.5 text-left text-sm text-muted hover:bg-line/50 hover:text-fg">{t("Sign out")}</button></form><LanguageSwitch /></div></div>);
  return (<>
    <aside className="sticky top-0 hidden h-screen flex-col gap-4 border-r border-line bg-surface p-3 md:flex">
      <div className="px-2 pt-1 text-sm font-semibold tracking-tight">{brand.name}</div>
      <Switcher workspaces={workspaces} current={current} t={t} /><div className="flex-1 overflow-y-auto"><Nav counts={counts} t={t} /></div>{foot}</aside>
    <details className="border-b border-line bg-surface md:hidden"><summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold">{brand.name}<span className="text-muted">{t("Menu")}</span></summary>
      <div className="space-y-4 p-3"><Switcher workspaces={workspaces} current={current} t={t} /><Nav counts={counts} t={t} />{foot}</div></details>
  </>);
}
