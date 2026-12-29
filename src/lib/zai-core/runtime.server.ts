import { getConfiguredProvider } from "@/lib/ai/cloudflare";
import { createCoreStore } from "./database.server";
import { handleCore } from "./handler.server";
export function coreEndpoint(
  request: Request,
  action: "health" | "ready" | "models" | "inference",
) {
  return handleCore(request, action, { store: createCoreStore, provider: getConfiguredProvider });
}
