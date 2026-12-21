import { getT } from "@/lib/i18n/server";
import { Tr } from "@/components/i18n-bits";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import { Button, Empty, Field, PageHeader, Select } from "@/components/ui";
import { createTask, deleteTask, toggleTask } from "@/lib/actions/crm";
import { fmtDate } from "@/lib/format";
import { getAppContext, getMembers } from "@/lib/workspace";
export const generateMetadata = titled("Tasks");
export default async function TasksPage() {
  const t = await getT();
  const { supabase, current } = await getAppContext();
  const [{ data: tasks }, members] = await Promise.all([
    supabase.from("tasks").select("id,title,status,due_at,assigned_to,lead_id,created_by").eq("workspace_id", current.id).order("due_at", { ascending: true, nullsFirst: false }).limit(200), getMembers(supabase, current.id)]);
  const open = (tasks ?? []).filter((task) => task.status === "open"); const done = (tasks ?? []).filter((task) => task.status === "done").slice(0, 20);
  const canWrite = current.role !== "viewer"; const now = Date.now();
  const Row = ({ task }: { task: NonNullable<typeof tasks>[number] }) => (<li className="flex items-center gap-3 px-4 py-2.5 text-sm">
    <form action={toggleTask}><input type="hidden" name="id" value={task.id} /><input type="hidden" name="done" value={String(task.status !== "done")} />
      <button disabled={!canWrite} aria-label={task.status === "done" ? t("Reopen task") : t("Complete task")} className="grid h-5 w-5 place-items-center rounded border border-line text-xs hover:bg-surface">{task.status === "done" ? "✓" : ""}</button></form>
    <div className="min-w-0 flex-1"><p className={task.status === "done" ? "text-muted line-through" : ""}>{task.title}</p>
      <p className="text-xs text-muted">{members.find((m) => m.id === task.assigned_to)?.name ?? t("Unassigned")}{task.lead_id && <> · <Link href={`/leads/${task.lead_id}`} className="underline"><Tr s="Lead" /></Link></>}</p></div>
    {task.due_at && <time dateTime={task.due_at} className={`text-xs ${task.status === "open" && new Date(task.due_at).getTime() < now ? "font-medium text-danger" : "text-muted"}`}>{fmtDate(task.due_at)}</time>}
    {canWrite && (current.role !== "member" || task.created_by) && <form action={deleteTask}><input type="hidden" name="id" value={task.id} /><button aria-label={t("Delete task")} className="text-xs text-muted hover:text-danger"><Tr s="Delete" /></button></form>}</li>);
  return (<div className="mx-auto max-w-3xl"><PageHeader title={t("Tasks")} sub={t("{n} open", { n: open.length })} />
    {canWrite && <form action={createTask} className="mb-6 grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
      <Field label={t("New task")} id="title" required maxLength={200} placeholder={t("Call back about the quote")} /><Field label={t("Due")} id="due" type="date" />
      <div className="space-y-1.5"><label htmlFor="assignedTo" className="text-sm font-medium"><Tr s="Assignee" /></label><Select id="assignedTo" name="assignedTo"><option value="">{t("Unassigned")}</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></div>
      <Button type="submit"><Tr s="Add task" /></Button></form>}
    {open.length === 0 ? <Empty title={t("Nothing to do")}><Tr s="Create a task here, or from a lead." /></Empty> : <ul className="divide-y divide-line rounded-lg border border-line">{open.map((task) => <Row key={task.id} task={task} />)}</ul>}
    {done.length > 0 && <><h2 className="mb-2 mt-8 text-sm font-medium"><Tr s="Completed" /></h2><ul className="divide-y divide-line rounded-lg border border-line">{done.map((task) => <Row key={task.id} task={task} />)}</ul></>}</div>);
}
