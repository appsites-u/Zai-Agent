import { createFileRoute } from "@tanstack/react-router";
import { coreEndpoint } from "@/lib/zai-core/runtime.server";
export const Route = createFileRoute("/api/public/v1/models")({
  server: { handlers: { GET: ({ request }) => coreEndpoint(request, "models") } },
});
