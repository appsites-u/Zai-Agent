import { createFileRoute } from "@tanstack/react-router";
import { CoreAdminPage } from "@/components/workspace/core-admin";
import { WorkspaceError } from "@/components/workspace/route-state";
import { useCan } from "@/components/workspace/common";
export const Route = createFileRoute("/_authenticated/core")({
  head: () => ({
    meta: [
      { title: "ZAI CORE — Zai Agent" },
      { name: "description", content: "Tenant-scoped inference API administration." },
      { property: "og:title", content: "ZAI CORE — Zai Agent" },
      { property: "og:description", content: "Tenant-scoped inference API administration." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Gate,
  errorComponent: WorkspaceError,
});
function Gate() {
  return useCan("admin") ? (
    <CoreAdminPage />
  ) : (
    <p className="py-24 text-center text-muted-foreground">Admins only.</p>
  );
}
