import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  Bot,
  FolderKanban,
  ListChecks,
  ShieldCheck,
  ArrowUpRight,
  Plus,
  Activity,
  Plug,
  ArrowRight,
} from "lucide-react";
import { workspaceQuery } from "@/lib/workspace-query";
import { Button } from "@/components/ui/button";
export function Status({ value }: { value: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-border px-2 py-1 font-mono text-[10px] ${["active", "enabled", "done", "succeeded", "configured", "approved", "ok"].includes(value) ? "text-primary" : ["failed", "error", "rejected"].includes(value) ? "text-destructive" : ["pending", "awaiting_approval", "not_configured"].includes(value) ? "text-warning" : "text-muted-foreground"}`}
    >
      <span className="size-1 rounded-full bg-current" />
      {value.replaceAll("_", " ")}
    </span>
  );
}
export function Dashboard() {
  const { data: d } = useSuspenseQuery(workspaceQuery);
  const stats = [
    {
      label: "Enabled agents",
      value: d.agents.filter((a) => a.enabled).length,
      total: `${d.agents.length} registered agents`,
      icon: Bot,
    },
    {
      label: "Active projects",
      value: d.projects.filter((p) => p.status === "active").length,
      total: `${d.departments.length} departments`,
      icon: FolderKanban,
    },
    {
      label: "Open tasks",
      value: d.tasks.filter((t) => !["done", "cancelled"].includes(t.status)).length,
      total: `${d.tasks.filter((t) => t.status === "done").length} completed`,
      icon: ListChecks,
    },
    {
      label: "Pending approvals",
      value: d.approvals.filter((a) => a.status === "pending").length,
      total: "Awaiting administrator review",
      icon: ShieldCheck,
    },
  ];
  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="mb-3 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            Intelligence operations
          </p>
          <h1 className="text-3xl font-semibold">Workspace overview</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Welcome back, {d.profile?.display_name || "team member"}.
          </p>
        </div>
        <Button asChild>
          <Link to="/tasks">
            <Plus />
            New task
          </Link>
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {stats.map((s) => (
          <article key={s.label} className="rounded-md border border-border bg-card p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <s.icon className="size-4 text-muted-foreground" />
            </div>
            <p className="mt-5 font-mono text-3xl font-medium">
              {s.value.toString().padStart(2, "0")}
            </p>
            <p className="mt-3 text-[11px] text-muted-foreground">{s.total}</p>
          </article>
        ))}
      </div>
      <div className="mt-10 grid gap-10 xl:grid-cols-[1.65fr_1fr]">
        <section>
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-base font-semibold">Recent tasks</h2>
            <Button variant="link" asChild size="sm">
              <Link to="/tasks">
                All tasks
                <ArrowUpRight />
              </Link>
            </Button>
          </div>
          <div className="border-y border-border">
            {d.tasks.length ? (
              d.tasks.slice(0, 6).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-4 border-b border-border py-4 last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{t.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {d.projects.find((p) => p.id === t.project_id)?.name} · {t.priority}
                    </p>
                  </div>
                  <Status value={t.status} />
                </div>
              ))
            ) : (
              <div className="py-14 text-center">
                <ListChecks className="mx-auto mb-4 size-7 text-muted-foreground" />
                <h3 className="text-sm font-medium">No tasks yet</h3>
                <p className="mt-2 text-xs text-muted-foreground">
                  Your team’s work will appear here.
                </p>
                <Button variant="link" asChild className="mt-3">
                  <Link to="/projects">
                    Create your first project
                    <ArrowRight />
                  </Link>
                </Button>
              </div>
            )}
          </div>
          <div className="mb-5 mt-9 flex items-center justify-between">
            <h2 className="text-base font-semibold">Agent registry</h2>
            <Button variant="link" asChild size="sm">
              <Link to="/agents">
                View registry
                <ArrowUpRight />
              </Link>
            </Button>
          </div>
          {d.agents.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {d.agents.slice(0, 4).map((a) => (
                <article
                  key={a.id}
                  className="flex items-center gap-3 rounded-md border border-border bg-card p-4"
                >
                  <Bot className="size-5 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{a.name}</p>
                    <p className="mt-1 truncate text-[11px] text-muted-foreground">
                      {a.role || "General agent"}
                    </p>
                  </div>
                  <Status value={a.enabled ? "enabled" : "disabled"} />
                </article>
              ))}
            </div>
          ) : (
            <p className="border-y border-border py-8 text-sm text-muted-foreground">
              No agents registered.
            </p>
          )}
        </section>
        <section>
          <div className="mb-5 flex items-center gap-2">
            <Plug className="size-4 text-muted-foreground" />
            <h2 className="text-base font-semibold">Connection status</h2>
          </div>
          {d.integrations.map((i) => (
            <div key={i.id} className="border-y border-border py-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium">{i.name}</p>
                <Status value={i.status} />
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {i.status === "not_configured"
                  ? "Credentials have not been verified. AI execution is unavailable until setup is complete."
                  : i.notes}
              </p>
              <Button variant="link" size="sm" asChild className="mt-4 px-0">
                <Link to="/setup">
                  Review setup
                  <ArrowUpRight />
                </Link>
              </Button>
            </div>
          ))}
          <h2 className="mb-5 mt-9 flex items-center gap-2 text-base font-semibold">
            <Activity className="size-4 text-muted-foreground" />
            Recent activity
          </h2>
          {d.runs.length ? (
            d.runs.slice(0, 5).map((r) => (
              <div key={r.id} className="mb-4 border-l-2 border-border pl-4">
                <p className="text-xs font-medium">
                  {d.tasks.find((t) => t.id === r.task_id)?.title || "Task run"}
                </p>
                <div className="mt-2">
                  <Status value={r.status} />
                </div>
              </div>
            ))
          ) : (
            <p className="border-y border-border py-8 text-sm text-muted-foreground">
              No task runs recorded.
            </p>
          )}
          <div className="mt-10 flex items-center gap-2 font-mono text-[10px] text-muted-foreground">
            <span className="size-1.5 rounded-full bg-primary" />
            LIVE WORKSPACE DATA
          </div>
        </section>
      </div>
    </>
  );
}
