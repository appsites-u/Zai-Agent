import { Suspense, useState } from "react";
import { Link, Outlet, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Building2,
  Bot,
  FolderKanban,
  ListChecks,
  MessageSquare,
  Plug,
  ShieldCheck,
  History,
  Settings,
  KeyRound,
  PanelLeftClose,
  Menu,
  LogOut,
  CircleHelp,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { workspaceQuery } from "@/lib/workspace-query";
import { roleAllows } from "@/lib/roles";
import { Logo } from "./auth";
import { ThemeToggle } from "./theme";
export const navItems = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/departments", label: "Departments", icon: Building2 },
  { to: "/agents", label: "Agents", icon: Bot },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/tasks", label: "Tasks & runs", icon: ListChecks },
  { to: "/conversations", label: "Conversations", icon: MessageSquare },
  { to: "/integrations", label: "Integrations", icon: Plug },
  { to: "/approvals", label: "Approvals", icon: ShieldCheck },
  { to: "/audit", label: "Audit log", icon: History },
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/core", label: "ZAI CORE", icon: KeyRound },
] as const;
export function WorkspaceShell() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-muted-foreground">
          Loading workspace…
        </div>
      }
    >
      <Shell />
    </Suspense>
  );
}
function Shell() {
  const { data } = useSuspenseQuery(workspaceQuery);
  const [open, setOpen] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const client = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter();
  async function logout() {
    await client.cancelQueries();
    client.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }
  const name = data.profile?.display_name || "Team member";
  const member = roleAllows(data.roles, "member");
  return (
    <div className="min-h-screen bg-background">
      <aside
        className={`workspace-sidebar fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-sidebar-border bg-sidebar px-4 py-6 ${open ? "sidebar-open" : ""}`}
      >
        <div className="mb-9 flex items-center gap-3 px-2">
          <Logo />
          <div>
            <p className="font-semibold">Zai Agent</p>
            <p className="font-mono text-[10px] text-muted-foreground">APP SITES / INTERNAL</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto lg:hidden"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
          >
            <PanelLeftClose />
          </Button>
        </div>
        <p className="mb-3 px-3 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
          Workspace
        </p>
        <nav className="space-y-1">
          {navItems
            .filter(
              (i) =>
                member &&
                (!(i.to === "/audit" || i.to === "/settings" || i.to === "/core") ||
                  roleAllows(data.roles, "admin")),
            )
            .map((item, index) => (
              <div key={item.to}>
                {index === 6 && <div className="my-5 border-t border-border" />}
                <Button
                  asChild
                  variant="ghost"
                  className={`h-10 w-full justify-start gap-3 px-3 text-sm ${path === item.to ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground"}`}
                >
                  <Link to={item.to} onClick={() => setOpen(false)}>
                    <item.icon size={17} />
                    {item.label}
                    {item.to === "/approvals" &&
                      data.approvals.some((a) => a.status === "pending") && (
                        <span className="ml-auto text-xs text-warning">
                          {data.approvals.filter((a) => a.status === "pending").length}
                        </span>
                      )}
                  </Link>
                </Button>
              </div>
            ))}
        </nav>
        <div className="mt-auto">
          <Button
            asChild
            variant="ghost"
            className="mb-4 w-full justify-start text-muted-foreground"
          >
            <Link to="/setup">
              <CircleHelp />
              Workspace setup
              <ArrowUpRight className="ml-auto" />
            </Link>
          </Button>
          <div className="flex items-center gap-3 border-t border-border px-2 pt-5">
            <span className="flex size-9 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
              {name.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium">{name}</p>
              <p className="mt-1 text-[10px] capitalize text-muted-foreground">
                {data.roles[0] || "Awaiting access"}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              title="Sign out"
              aria-label="Sign out"
              onClick={logout}
            >
              <LogOut />
            </Button>
          </div>
        </div>
      </aside>
      <div className="lg:pl-60">
        <header className="flex h-16 items-center justify-between border-b border-border px-5 sm:px-9">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation"
              onClick={() => setOpen(true)}
            >
              <Menu />
            </Button>
            <span className="text-xs text-muted-foreground">
              Workspace <span className="mx-3 text-border">/</span>
              <span className="text-foreground">
                {navItems.find((i) => i.to === path)?.label || "Setup"}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden rounded border border-border px-2 py-1 font-mono text-[10px] text-muted-foreground sm:inline">
              INTERNAL ONLY
            </span>
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto max-w-[1500px] px-5 py-8 sm:px-9 sm:py-10">
          {member ? (
            <Outlet />
          ) : (
            <div className="mx-auto max-w-lg py-24 text-center">
              <ShieldCheck className="mx-auto mb-5 size-10 text-warning" />
              <h1 className="text-2xl font-semibold">Your account is awaiting access</h1>
              <p className="mt-4 text-muted-foreground">
                An administrator must assign your workspace role before you can view App Sites data.
              </p>
              <Button
                className="mt-6"
                onClick={() => {
                  client.invalidateQueries();
                  router.invalidate();
                }}
              >
                Check access again
              </Button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
