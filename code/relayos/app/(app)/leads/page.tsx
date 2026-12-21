import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Button, Empty, PageHeader, Select, statusTone } from "@/components/ui";
import { NewLeadForm } from "@/components/new-lead-form";
import { LEAD_STATUSES, label, sourceLabel } from "@/lib/constants";
import { escapeLike, fmtDate } from "@/lib/format";
import { getAppContext, getMembers } from "@/lib/workspace";
export const generateMetadata = titled("Leads");
const PAGE = 50;
export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string; new?: string }> }) {
  const t = await getT();
  const sp = await searchParams; const { supabase, current } = await getAppContext();
  const page = Math.max(1, Number(sp.page) || 1); const q = (sp.q ?? "").trim().slice(0, 100);
  let query = supabase.from("leads").select("id,title,status,priority,source,tags,assigned_to,customer_id,created_at", { count: "exact" }).eq("workspace_id", current.id).order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (q) query = query.ilike("title", `%${escapeLike(q)}%`);
  if (sp.status && (LEAD_STATUSES as readonly string[]).includes(sp.status)) query = query.eq("status", sp.status);
  const { data: leads, count } = await query;
  const custIds = [...new Set((leads ?? []).map((l) => l.customer_id).filter(Boolean))];
  const [{ data: custs }, members] = await Promise.all([custIds.length ? supabase.from("customers").select("id,name").in("id", custIds) : Promise.resolve({ data: [] }), getMembers(supabase, current.id)]);
  const canWrite = current.role !== "viewer"; const total = count ?? 0;
  const href = (p: number) => `/leads?${new URLSearchParams({ ...(q && { q }), ...(sp.status && { status: sp.status }), page: String(p) })}`;
  return (<div className="mx-auto max-w-5xl">
    <PageHeader title={t("Leads")} sub={t(total === 1 ? "{n} lead" : "{n} leads", { n: total })} />
    {canWrite && <details className="mb-6" open={sp.new === "1"}><summary className="inline-flex h-9 cursor-pointer list-none items-center rounded-md bg-fg px-4 text-sm font-medium text-bg"><Tr s="New lead" /></summary><div className="mt-3"><NewLeadForm /></div></details>}
    <form className="mb-4 flex flex-wrap gap-2" role="search"><input name="q" defaultValue={q} placeholder={t("Search leads")} aria-label={t("Search leads")} className="h-9 min-w-0 flex-1 rounded-md border border-line bg-bg px-3 text-sm" />
      <Select name="status" defaultValue={sp.status ?? ""} aria-label={t("Status")}><option value="">{t("All statuses")}</option>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{t(label(s))}</option>)}</Select><Button variant="outline" type="submit"><Tr s="Filter" /></Button></form>
    {(leads ?? []).length === 0 ? <Empty title={q || sp.status ? t("No leads match") : t("No leads yet")}>{q || sp.status ? t("Try a different search or filter.") : t("Create a lead, or share your website form from Settings to receive inquiries.")}</Empty> : (
      <div className="overflow-x-auto rounded-lg border border-line"><table className="w-full text-sm"><thead className="bg-surface text-left text-xs text-muted"><tr>
        {([["Lead", ""], ["Contact", "hidden sm:table-cell"], ["Status", ""], ["Priority", "hidden md:table-cell"], ["Source", "hidden lg:table-cell"], ["Owner", "hidden lg:table-cell"], ["Created", "hidden md:table-cell"]] as const).map(([h, c]) => <th key={h} className={`px-4 py-2.5 font-normal ${c}`}>{t(h)}</th>)}</tr></thead><tbody>
        {(leads ?? []).map((l) => (<tr key={l.id} className="border-t border-line hover:bg-surface">
          <td className="px-4 py-2.5"><Link href={`/leads/${l.id}`} className="font-medium hover:underline">{l.title}</Link>{l.tags.length > 0 && <span className="ml-2 text-xs text-muted">{l.tags.join(", ")}</span>}</td>
          <td className="hidden px-4 py-2.5 text-muted sm:table-cell">{(custs ?? []).find((c) => c.id === l.customer_id)?.name ?? "–"}</td>
          <td className="px-4 py-2.5"><Badge tone={statusTone(l.status)}>{t(label(l.status))}</Badge></td><td className="hidden px-4 py-2.5 md:table-cell">{t(label(l.priority))}</td>
          <td className="hidden px-4 py-2.5 text-muted lg:table-cell">{t(sourceLabel(l.source))}</td><td className="hidden px-4 py-2.5 text-muted lg:table-cell">{members.find((m) => m.id === l.assigned_to)?.name ?? t("Unassigned")}</td>
          <td className="hidden whitespace-nowrap px-4 py-2.5 text-muted md:table-cell">{fmtDate(l.created_at)}</td></tr>))}</tbody></table></div>)}
    {total > PAGE && <nav className="mt-4 flex justify-between text-sm" aria-label={t("Pagination")}>{page > 1 ? <Link href={href(page - 1)}><Tr s="Previous" /></Link> : <span />}{page * PAGE < total && <Link href={href(page + 1)}><Tr s="Next" /></Link>}</nav>}
  </div>);
}
