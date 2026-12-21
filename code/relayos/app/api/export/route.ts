import { NextResponse, type NextRequest } from "next/server";
import { getAppContext } from "@/lib/workspace";
import { toCsv } from "@/lib/csv";
export const dynamic = "force-dynamic";

const KINDS = {
  customers: { table: "customers", cols: ["name", "email", "phone", "company", "created_at"] },
  leads: { table: "leads", cols: ["title", "status", "priority", "source", "tags", "value_cents", "ai_score", "created_at", "updated_at"] },
  appointments: { table: "appointments", cols: ["title", "starts_at", "ends_at", "status", "source", "notes", "created_at"] },
  tasks: { table: "tasks", cols: ["title", "status", "due_at", "created_at", "completed_at"] },
} as const;

/** Owners/admins download their workspace data as CSV (data portability). RLS still scopes every row. */
export async function GET(req: NextRequest) {
  const kind = req.nextUrl.searchParams.get("kind") as keyof typeof KINDS;
  const spec = KINDS[kind];
  if (!spec) return NextResponse.json({ error: "unknown export" }, { status: 400 });
  const { supabase, current } = await getAppContext();
  if (!["owner", "admin"].includes(current.role)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(spec.table).select(spec.cols.join(",")).eq("workspace_id", current.id).order("created_at").range(from, from + 999);
    if (error) return NextResponse.json({ error: "export failed" }, { status: 500 });
    rows.push(...((data ?? []) as unknown as Record<string, unknown>[]));
    if (!data || data.length < 1000) break;
  }
  const name = `${current.slug || "workspace"}-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse(toCsv(rows, [...spec.cols]), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
