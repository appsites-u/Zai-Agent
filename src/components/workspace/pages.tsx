import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  Play,
  RotateCcw,
  Send,
  Loader2,
  Bot,
  CheckCircle2,
  XCircle,
  PlugZap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Status } from "./dashboard";
import {
  PageHeader,
  Empty,
  EntityDialog,
  DeleteRequest,
  useWorkspace,
  useCan,
  errText,
  type Field,
} from "./common";
import { runTask, sendChatMessage, getMessages, testAiConnection } from "@/lib/ai.functions";
import { decideApproval, manageRole, saveSettings } from "@/lib/workspace.functions";
import { SUGGESTED_MODELS, DEFAULT_MODEL } from "@/lib/ai/provider";
import { primaryRole } from "@/lib/roles";

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString() : "—");
const row =
  "flex flex-wrap items-center justify-between gap-3 border-b border-border py-4 last:border-b-0";
function useDeptOptions() {
  return useWorkspace().departments.map((d) => ({ value: d.id, label: d.name }));
}

export function DepartmentsPage() {
  const d = useWorkspace();
  const w = useCan("writer");
  const fields: Field[] = [
    { name: "name", label: "Name", required: true },
    { name: "description", label: "Description", type: "textarea" },
  ];
  return (
    <>
      <PageHeader
        eyebrow="Organisation"
        title="Departments"
        description="Group agents and projects by the team that owns them."
        action={
          w && (
            <EntityDialog
              entity="departments"
              title="New department"
              initial={{ name: "", description: "" }}
              fields={fields}
              trigger={
                <Button>
                  <Plus />
                  New department
                </Button>
              }
            />
          )
        }
      />
      {d.departments.length ? (
        <div className="border-y border-border">
          {d.departments.map((x) => (
            <div key={x.id} className={row}>
              <div className="min-w-0">
                <p className="font-medium">{x.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {x.description || "No description"} ·{" "}
                  {d.agents.filter((a) => a.department_id === x.id).length} agents ·{" "}
                  {d.projects.filter((p) => p.department_id === x.id).length} projects
                </p>
              </div>
              {w && (
                <div className="flex gap-1">
                  <EntityDialog
                    entity="departments"
                    id={x.id}
                    title="Edit department"
                    initial={{ name: x.name, description: x.description }}
                    fields={fields}
                    trigger={
                      <Button size="sm" variant="ghost">
                        <Pencil />
                        Edit
                      </Button>
                    }
                  />
                  <DeleteRequest entity="department" id={x.id} name={x.name} />
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="No departments"
          text={w ? "Create the first department." : "An operator or admin can add departments."}
        />
      )}
    </>
  );
}

export function AgentsPage() {
  const d = useWorkspace();
  const admin = useCan("admin");
  const depts = useDeptOptions();
  const fields: Field[] = [
    { name: "name", label: "Name", required: true },
    { name: "department_id", label: "Department", type: "select", options: depts },
    { name: "role", label: "Role" },
    { name: "system_instructions", label: "System instructions", type: "textarea" },
    { name: "model_id", label: `Cloudflare model ID (e.g. ${DEFAULT_MODEL})`, required: true },
    { name: "temperature", label: "Temperature (0–2)", type: "number" },
    { name: "enabled", label: "Enabled", type: "checkbox" },
  ];
  const blank = {
    name: "",
    department_id: "",
    role: "",
    system_instructions: "",
    model_id: DEFAULT_MODEL,
    temperature: 0.4,
    enabled: true,
  };
  return (
    <>
      <PageHeader
        eyebrow="Registry"
        title="Agents"
        description="AI agents, their instructions and the Cloudflare model each one uses. Only admins can change agents."
        action={
          admin && (
            <EntityDialog
              entity="agents"
              title="New agent"
              initial={blank}
              fields={fields}
              trigger={
                <Button>
                  <Plus />
                  New agent
                </Button>
              }
            />
          )
        }
      />
      {d.agents.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {d.agents.map((a) => (
            <article key={a.id} className="rounded-md border border-border bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Bot className="size-5 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{a.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {a.role || "General agent"} ·{" "}
                      {d.departments.find((x) => x.id === a.department_id)?.name ?? "No department"}
                    </p>
                  </div>
                </div>
                <Status value={a.enabled ? "enabled" : "disabled"} />
              </div>
              <p className="mt-4 font-mono text-[11px] text-muted-foreground">
                {a.model_id} · temp {String(a.temperature)}
              </p>
              <p className="mt-3 line-clamp-3 text-xs text-muted-foreground">
                {a.system_instructions || "No system instructions."}
              </p>
              {admin && (
                <div className="mt-4 flex gap-1">
                  <EntityDialog
                    entity="agents"
                    id={a.id}
                    title="Edit agent"
                    initial={{
                      name: a.name,
                      department_id: a.department_id ?? "",
                      role: a.role,
                      system_instructions: a.system_instructions,
                      model_id: a.model_id,
                      temperature: Number(a.temperature),
                      enabled: a.enabled,
                    }}
                    fields={fields}
                    trigger={
                      <Button size="sm" variant="ghost">
                        <Pencil />
                        Edit
                      </Button>
                    }
                  />
                  <DeleteRequest entity="agent" id={a.id} name={a.name} />
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title="No agents"
          text={admin ? "Register the first agent." : "An admin can register agents."}
        />
      )}
      <p className="mt-6 text-xs text-muted-foreground">
        Suggested models: {SUGGESTED_MODELS.join(", ")}
      </p>
    </>
  );
}

export function ProjectsPage() {
  const d = useWorkspace();
  const w = useCan("writer");
  const depts = useDeptOptions();
  const fields: Field[] = [
    { name: "name", label: "Name", required: true },
    { name: "description", label: "Description", type: "textarea" },
    { name: "department_id", label: "Department", type: "select", options: depts },
    {
      name: "status",
      label: "Status",
      type: "select",
      required: true,
      options: ["active", "paused", "completed", "archived"].map((v) => ({ value: v, label: v })),
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="Work"
        title="Projects"
        description="Projects collect the tasks your agents work on."
        action={
          w && (
            <EntityDialog
              entity="projects"
              title="New project"
              initial={{ name: "", description: "", department_id: "", status: "active" }}
              fields={fields}
              trigger={
                <Button>
                  <Plus />
                  New project
                </Button>
              }
            />
          )
        }
      />
      {d.projects.length ? (
        <div className="border-y border-border">
          {d.projects.map((p) => (
            <div key={p.id} className={row}>
              <div className="min-w-0">
                <p className="font-medium">{p.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {d.departments.find((x) => x.id === p.department_id)?.name ?? "No department"} ·{" "}
                  {d.tasks.filter((t) => t.project_id === p.id).length} tasks
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Status value={p.status} />
                {w && (
                  <>
                    <EntityDialog
                      entity="projects"
                      id={p.id}
                      title="Edit project"
                      initial={{
                        name: p.name,
                        description: p.description,
                        department_id: p.department_id ?? "",
                        status: p.status,
                      }}
                      fields={fields}
                      trigger={
                        <Button size="sm" variant="ghost">
                          <Pencil />
                          Edit
                        </Button>
                      }
                    />
                    <DeleteRequest entity="project" id={p.id} name={p.name} />
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="No projects"
          text={w ? "Create a project, then add tasks." : "An operator or admin can add projects."}
        />
      )}
    </>
  );
}

function RunButton({ taskId, retry }: { taskId: string; retry: boolean }) {
  const run = useServerFn(runTask);
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => run({ data: { taskId } }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ["workspace"] });
      if (r.outcome === "succeeded") toast.success("Run succeeded");
      else if (r.outcome === "failed") toast.error(r.error);
      else if (r.outcome === "approval_requested")
        toast.message("Approval requested from an admin");
      else toast.message("Still awaiting admin approval");
    },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <Button
      size="sm"
      variant={retry ? "outline" : "default"}
      disabled={m.isPending}
      onClick={() => m.mutate()}
    >
      {m.isPending ? <Loader2 className="animate-spin" /> : retry ? <RotateCcw /> : <Play />}
      {retry ? "Retry" : "Run"}
    </Button>
  );
}

export function TasksPage() {
  const d = useWorkspace();
  const w = useCan("writer");
  const [open, setOpen] = useState<string | null>(null);
  const fields: Field[] = [
    { name: "title", label: "Title", required: true },
    { name: "description", label: "Description", type: "textarea" },
    {
      name: "project_id",
      label: "Project",
      type: "select",
      required: true,
      options: d.projects.map((p) => ({ value: p.id, label: p.name })),
    },
    {
      name: "agent_id",
      label: "Agent",
      type: "select",
      options: d.agents.map((a) => ({ value: a.id, label: a.name })),
    },
    {
      name: "priority",
      label: "Priority",
      type: "select",
      required: true,
      options: ["low", "medium", "high", "urgent"].map((v) => ({ value: v, label: v })),
    },
    {
      name: "status",
      label: "Status",
      type: "select",
      required: true,
      options: ["todo", "in_progress", "done", "failed", "cancelled"].map((v) => ({
        value: v,
        label: v.replace("_", " "),
      })),
    },
    {
      name: "requires_approval",
      label: "Requires admin approval before running",
      type: "checkbox",
    },
  ];
  return (
    <>
      <PageHeader
        eyebrow="Execution"
        title="Tasks & runs"
        description="Assign tasks to agents and run them on Cloudflare Workers AI. Every attempt is recorded."
        action={
          w &&
          (d.projects.length ? (
            <EntityDialog
              entity="tasks"
              title="New task"
              initial={{
                title: "",
                description: "",
                project_id: d.projects[0]?.id ?? "",
                agent_id: "",
                priority: "medium",
                status: "todo",
                requires_approval: false,
              }}
              fields={fields}
              trigger={
                <Button>
                  <Plus />
                  New task
                </Button>
              }
            />
          ) : (
            <Button disabled>Create a project first</Button>
          ))
        }
      />
      {d.tasks.length ? (
        <div className="border-y border-border">
          {d.tasks.map((t) => {
            const runs = d.runs.filter((r) => r.task_id === t.id);
            return (
              <div key={t.id} className="border-b border-border py-4 last:border-b-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    className="min-w-0 text-left"
                    onClick={() => setOpen(open === t.id ? null : t.id)}
                  >
                    <p className="font-medium">{t.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {d.projects.find((p) => p.id === t.project_id)?.name} ·{" "}
                      {d.agents.find((a) => a.id === t.agent_id)?.name ?? "Unassigned"} ·{" "}
                      {t.priority}
                      {t.requires_approval
                        ? ` · ${t.approved_at ? "approved" : "needs approval"}`
                        : ""}{" "}
                      · {runs.length} runs
                    </p>
                  </button>
                  <div className="flex items-center gap-2">
                    <Status value={t.status} />
                    {w && !["cancelled", "awaiting_approval", "in_progress"].includes(t.status) && (
                      <RunButton taskId={t.id} retry={t.status === "failed"} />
                    )}
                    {w && (
                      <EntityDialog
                        entity="tasks"
                        id={t.id}
                        title="Edit task"
                        initial={{
                          title: t.title,
                          description: t.description,
                          project_id: t.project_id,
                          agent_id: t.agent_id ?? "",
                          priority: t.priority,
                          status: t.status === "awaiting_approval" ? "todo" : t.status,
                          requires_approval: t.requires_approval,
                        }}
                        fields={fields}
                        trigger={
                          <Button size="sm" variant="ghost" aria-label="Edit task">
                            <Pencil />
                          </Button>
                        }
                      />
                    )}
                  </div>
                </div>
                {open === t.id && (
                  <div className="mt-4 space-y-3 rounded-md bg-muted/40 p-4">
                    {t.description && (
                      <p className="whitespace-pre-wrap text-sm">{t.description}</p>
                    )}
                    {runs.length ? (
                      runs.map((r) => (
                        <div key={r.id} className="rounded border border-border bg-card p-3">
                          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                            <Status value={r.status} />
                            Attempt {r.attempt} · {r.model_id} · {r.latency_ms ?? "—"} ms ·{" "}
                            {fmt(r.created_at)}
                          </div>
                          {r.output && (
                            <p className="mt-3 whitespace-pre-wrap text-sm">{r.output}</p>
                          )}
                          {r.error && <p className="mt-3 text-sm text-destructive">{r.error}</p>}
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-muted-foreground">No runs yet.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <Empty
          title="No tasks"
          text={w ? "Create a task and assign an agent." : "Operators and admins create tasks."}
        />
      )}
    </>
  );
}

export function ConversationsPage() {
  const d = useWorkspace();
  const qc = useQueryClient();
  const [convId, setConvId] = useState<string | null>(d.conversations[0]?.id ?? null);
  const enabled = d.agents.filter((a) => a.enabled);
  const current = d.conversations.find((c) => c.id === convId);
  const [agentId, setAgentId] = useState<string>(current?.agent_id ?? enabled[0]?.id ?? "");
  const [text, setText] = useState("");
  const fetchMsgs = useServerFn(getMessages);
  const send = useServerFn(sendChatMessage);
  const msgs = useQuery({
    queryKey: ["messages", convId],
    queryFn: () => fetchMsgs({ data: { conversationId: convId! } }),
    enabled: !!convId,
  });
  const m = useMutation({
    mutationFn: (content: string) =>
      send({ data: { conversationId: convId, agentId: current?.agent_id ?? agentId, content } }),
    onSuccess: async (r) => {
      setText("");
      setConvId(r.conversationId);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["workspace"] }),
        qc.invalidateQueries({ queryKey: ["messages", r.conversationId] }),
      ]);
    },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <>
      <PageHeader
        eyebrow="Chat"
        title="Conversations"
        description="Private conversations with your agents. Replies come from Cloudflare Workers AI; failures are shown as errors, never as replies."
        action={
          <Button variant="outline" onClick={() => setConvId(null)}>
            <Plus />
            New conversation
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-1">
          {d.conversations.length ? (
            d.conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => setConvId(c.id)}
                className={`block w-full truncate rounded-md px-3 py-2 text-left text-sm ${c.id === convId ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted"}`}
              >
                {c.title}
                <span className="block text-[10px]">
                  {d.agents.find((a) => a.id === c.agent_id)?.name ?? "Agent removed"}
                </span>
              </button>
            ))
          ) : (
            <p className="text-xs text-muted-foreground">No conversations yet.</p>
          )}
        </aside>
        <section className="flex min-h-[60vh] flex-col rounded-md border border-border bg-card">
          <div className="flex items-center gap-3 border-b border-border p-4">
            {current ? (
              <p className="text-sm font-medium">{current.title}</p>
            ) : enabled.length ? (
              <>
                <span className="text-sm text-muted-foreground">Agent</span>
                <select
                  aria-label="Agent"
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                >
                  {enabled.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                No enabled agents. An admin must register one first.
              </p>
            )}
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {convId && msgs.isLoading && <Loader2 className="animate-spin text-muted-foreground" />}
            {msgs.data?.map((x) =>
              x.error_code ? (
                <p
                  key={x.id}
                  role="alert"
                  className="rounded-md border border-destructive/40 p-3 text-sm text-destructive"
                >
                  Error: {x.content}
                </p>
              ) : (
                <div
                  key={x.id}
                  className={
                    x.role === "user"
                      ? "ml-auto max-w-[80%] rounded-md bg-primary px-4 py-3 text-sm text-primary-foreground"
                      : "max-w-[85%] whitespace-pre-wrap text-sm"
                  }
                >
                  {x.content}
                </div>
              ),
            )}
            {!convId && (
              <p className="text-sm text-muted-foreground">Start by sending a message.</p>
            )}
            {m.isPending && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" />
                Waiting for the agent…
              </p>
            )}
          </div>
          <form
            className="flex gap-2 border-t border-border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) m.mutate(text.trim());
            }}
          >
            <Textarea
              aria-label="Message"
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Message your agent…"
              className="resize-none"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (text.trim()) m.mutate(text.trim());
                }
              }}
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Send"
              disabled={m.isPending || !text.trim() || (!current && !agentId)}
            >
              <Send />
            </Button>
          </form>
        </section>
      </div>
    </>
  );
}

export function IntegrationsPage() {
  const d = useWorkspace();
  const admin = useCan("admin");
  const fields: Field[] = [
    { name: "name", label: "Name", required: true },
    { name: "kind", label: "Kind" },
    { name: "notes", label: "Notes", type: "textarea" },
  ];
  return (
    <>
      <PageHeader
        eyebrow="Connections"
        title="Integrations"
        description="Registry of external services. Status only changes when a real connection test runs — it is never set by hand."
        action={
          admin && (
            <EntityDialog
              entity="integrations"
              title="New integration"
              initial={{ name: "", kind: "other", notes: "" }}
              fields={fields}
              trigger={
                <Button>
                  <Plus />
                  Add integration
                </Button>
              }
            />
          )
        }
      />
      <div className="border-y border-border">
        {d.integrations.map((i) => (
          <div key={i.id} className={row}>
            <div className="min-w-0">
              <p className="font-medium">{i.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {i.kind} · secrets: {i.env_vars.length ? i.env_vars.join(", ") : "none"} · last
                checked {fmt(i.last_checked_at)}
              </p>
              {i.notes && <p className="mt-2 text-xs text-muted-foreground">{i.notes}</p>}
            </div>
            <div className="flex items-center gap-1">
              <Status value={i.status} />
              {admin && (
                <EntityDialog
                  entity="integrations"
                  id={i.id}
                  title="Edit integration"
                  initial={{ name: i.name, kind: i.kind, notes: i.notes }}
                  fields={fields}
                  trigger={
                    <Button size="sm" variant="ghost">
                      <Pencil />
                      Edit
                    </Button>
                  }
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function ApprovalsPage() {
  const d = useWorkspace();
  const admin = useCan("admin");
  const decide = useServerFn(decideApproval);
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (v: { id: string; approve: boolean }) => decide({ data: { ...v, note: "" } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["workspace"] });
      toast.success("Decision recorded");
    },
    onError: (e) => toast.error(errText(e)),
  });
  const name = (id: string) =>
    d.people.find((p) => p.id === id)?.display_name ??
    (id === d.profile?.id ? "You" : "Team member");
  return (
    <>
      <PageHeader
        eyebrow="Governance"
        title="Approvals"
        description="Deletions and approval-gated task runs wait here until an admin decides."
      />
      {d.approvals.length ? (
        <div className="border-y border-border">
          {d.approvals.map((a) => (
            <div key={a.id} className={row}>
              <div>
                <p className="font-medium">{a.summary || a.action}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {a.action.replace("_", " ")} · requested by {name(a.requested_by)} ·{" "}
                  {fmt(a.created_at)}
                  {a.decided_at ? ` · decided ${fmt(a.decided_at)}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Status value={a.status} />
                {admin && a.status === "pending" && (
                  <>
                    <Button
                      size="sm"
                      disabled={m.isPending}
                      onClick={() => m.mutate({ id: a.id, approve: true })}
                    >
                      <CheckCircle2 />
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={m.isPending}
                      onClick={() => m.mutate({ id: a.id, approve: false })}
                    >
                      <XCircle />
                      Reject
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="No approval requests"
          text="Requests appear here when someone asks to delete a record or run a gated task."
        />
      )}
    </>
  );
}

export function AuditPage() {
  const d = useWorkspace();
  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Audit log"
        description="The latest 100 changes, recorded automatically by the database."
      />
      {d.audit.length ? (
        <div className="overflow-x-auto border-y border-border">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-3 pr-4">When</th>
                <th className="pr-4">Who</th>
                <th className="pr-4">Action</th>
                <th className="pr-4">Record</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {d.audit.map((a) => (
                <tr key={a.id} className="border-t border-border">
                  <td className="whitespace-nowrap py-3 pr-4 text-xs">{fmt(a.created_at)}</td>
                  <td className="pr-4 text-xs">
                    {d.people.find((p) => p.id === a.actor_id)?.display_name ??
                      (a.actor_id ? "Unknown" : "System")}
                  </td>
                  <td className="pr-4 font-mono text-xs">{a.action}</td>
                  <td className="pr-4 text-xs">{a.entity}</td>
                  <td className="max-w-xs truncate font-mono text-[11px] text-muted-foreground">
                    {JSON.stringify(a.details)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No audit entries" text="Changes will be listed here." />
      )}
    </>
  );
}

export function SettingsPage() {
  const d = useWorkspace();
  const qc = useQueryClient();
  const role = useServerFn(manageRole);
  const save = useServerFn(saveSettings);
  const get = (k: string) => d.settings.find((s) => s.key === k)?.value;
  const [model, setModel] = useState(String(get("default_model") ?? DEFAULT_MODEL));
  const [timeout, setTimeoutMs] = useState(Number(get("ai_timeout_ms") ?? 30000));
  const inv = () => qc.invalidateQueries({ queryKey: ["workspace"] });
  const s = useMutation({
    mutationFn: () => save({ data: { default_model: model, ai_timeout_ms: timeout } }),
    onSuccess: async () => {
      await inv();
      toast.success("Settings saved");
    },
    onError: (e) => toast.error(errText(e)),
  });
  const r = useMutation({
    mutationFn: (v: { userId: string; role: "admin" | "operator" | "viewer" | "revoke" }) =>
      role({ data: v }),
    onSuccess: async () => {
      await inv();
      toast.success("Access updated");
    },
    onError: (e) => toast.error(errText(e)),
  });
  const usage = d.usage;
  const errors = usage.filter((u) => u.status === "error").length;
  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Settings"
        description="Team access, AI defaults and recent AI usage."
      />
      <section className="mb-10">
        <h2 className="mb-4 font-semibold">Team access</h2>
        <div className="border-y border-border">
          {d.people.map((p) => {
            const cur = primaryRole(
              d.roleRows.filter((x) => x.user_id === p.id).map((x) => x.role),
            );
            return (
              <div key={p.id} className={row}>
                <div>
                  <p className="text-sm font-medium">{p.display_name ?? p.email}</p>
                  <p className="text-xs text-muted-foreground">{p.email}</p>
                </div>
                <select
                  aria-label={`Role for ${p.email ?? p.id}`}
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  disabled={p.id === d.profile?.id || r.isPending}
                  value={cur ?? "revoke"}
                  onChange={(e) => r.mutate({ userId: p.id, role: e.target.value as "admin" })}
                >
                  <option value="admin">Admin</option>
                  <option value="operator">Operator</option>
                  <option value="viewer">Viewer</option>
                  <option value="revoke">No access</option>
                </select>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Admins manage everything. Operators create and run work. Viewers can read and chat. You
          cannot change your own role.
        </p>
      </section>
      <section className="mb-10 max-w-md space-y-4">
        <h2 className="font-semibold">AI defaults</h2>
        <label className="block text-sm font-medium">
          Default model (used for the connection test)
          <Input className="mt-2" value={model} onChange={(e) => setModel(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Request timeout (ms)
          <Input
            className="mt-2"
            type="number"
            min={1000}
            max={60000}
            value={timeout}
            onChange={(e) => setTimeoutMs(Number(e.target.value))}
          />
        </label>
        <Button disabled={s.isPending} onClick={() => s.mutate()}>
          Save settings
        </Button>
      </section>
      <section>
        <h2 className="mb-4 font-semibold">AI usage (last 100 calls)</h2>
        <p className="text-sm text-muted-foreground">
          {usage.length} calls · {errors} errors · avg latency{" "}
          {usage.length
            ? Math.round(usage.reduce((a, u) => a + (u.latency_ms ?? 0), 0) / usage.length)
            : 0}{" "}
          ms
        </p>
      </section>
    </>
  );
}

export function SetupPage() {
  const d = useWorkspace();
  const admin = useCan("admin");
  const test = useServerFn(testAiConnection);
  const qc = useQueryClient();
  const [result, setResult] = useState<{ status: string; message: string } | null>(null);
  const m = useMutation({
    mutationFn: () => test(),
    onSuccess: async (r) => {
      setResult(r);
      await qc.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (e) => toast.error(errText(e)),
  });
  const ai = d.integrations.find((i) => i.kind === "ai_provider");
  const steps = [
    ["Sign in", "You are signed in.", true],
    [
      "Admin assigned",
      "At least one workspace admin exists.",
      d.roleRows.some((r) => r.role === "admin"),
    ],
    [
      "Assign teammate roles",
      "Give other signed-up teammates operator or viewer access in Settings.",
      d.roleRows.length > 1,
    ],
    [
      "Add Cloudflare secrets",
      "Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in Project Settings → Secrets. Never paste them into chat or code.",
      ai?.status === "configured",
    ],
    [
      "Verify the connection",
      "Run the test below. Status only turns green after a real reply.",
      ai?.status === "configured",
    ],
    [
      "Create a department, agent and project",
      "Then add a task and run it.",
      d.agents.length > 0 && d.projects.length > 0,
    ],
  ] as const;
  return (
    <>
      <PageHeader
        eyebrow="Getting started"
        title="Workspace setup"
        description="What still needs to happen before agents can do real work."
      />
      <ol className="mb-10 space-y-4">
        {steps.map(([t, x, done], i) => (
          <li key={t} className="flex gap-4 rounded-md border border-border p-4">
            <span
              className={`flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs ${done ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground"}`}
            >
              {done ? "✓" : i + 1}
            </span>
            <div>
              <p className="text-sm font-medium">{t}</p>
              <p className="mt-1 text-xs text-muted-foreground">{x}</p>
            </div>
          </li>
        ))}
      </ol>
      <section className="rounded-md border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">Cloudflare Workers AI</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Last checked {fmt(ai?.last_checked_at ?? null)}
            </p>
          </div>
          <Status value={ai?.status ?? "not_configured"} />
        </div>
        {admin ? (
          <Button className="mt-4" disabled={m.isPending} onClick={() => m.mutate()}>
            {m.isPending ? <Loader2 className="animate-spin" /> : <PlugZap />}Test connection
          </Button>
        ) : (
          <p className="mt-4 text-xs text-muted-foreground">
            Only admins can run the connection test.
          </p>
        )}
        {result && (
          <p
            role="status"
            className={`mt-4 text-sm ${result.status === "configured" ? "text-primary" : "text-destructive"}`}
          >
            {result.message}
          </p>
        )}
      </section>
    </>
  );
}
