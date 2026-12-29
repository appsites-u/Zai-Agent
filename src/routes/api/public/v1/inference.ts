import { createFileRoute } from "@tanstack/react-router";
import { coreEndpoint } from "@/lib/zai-core/runtime.server";
export const Route = createFileRoute("/api/public/v1/inference")({
  server: { handlers: { POST: ({ request }) => coreEndpoint(request, "inference") } },
});
