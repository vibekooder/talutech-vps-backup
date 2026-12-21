import { Sidebar } from "@/components/sidebar";
import { getAppContext } from "@/lib/workspace";
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, workspaces, current } = await getAppContext();
  const head = (t: string) => supabase.from(t).select("id", { count: "exact", head: true }).eq("workspace_id", current.id).eq("status", "open");
  const [inbox, tasks] = await Promise.all([head("conversations"), head("tasks")]);
  return (<div className="min-h-screen md:grid md:grid-cols-[240px_1fr]"><Sidebar workspaces={workspaces} current={current} email={user.email} counts={{ inbox: inbox.count ?? 0, tasks: tasks.count ?? 0 }} /><div className="min-w-0 p-5 md:p-8">{children}</div></div>);
}
