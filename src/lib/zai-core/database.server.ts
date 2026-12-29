import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { z } from "zod";
import { CoreError, coreErrorCodes } from "./contracts";

const authResult = z.object({
  code: z.literal("ok"),
  client_id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  key_id: z.string().uuid(),
  allowed_models: z.array(z.string()),
});
export type CoreIdentity = z.infer<typeof authResult>;
export type FinishRecord = {
  status: "succeeded" | "failed" | "timed_out" | "aborted";
  errorCode: string | null;
  httpStatus: number;
  latencyMs: number;
  outputChars: number;
};
export interface CoreStore {
  authenticate(credential: string, scope: string): Promise<CoreIdentity>;
  begin(
    credential: string,
    requestId: string,
    model: string,
    stream: boolean,
    inputChars: number,
  ): Promise<void>;
  finish(requestId: string, record: FinishRecord): Promise<void>;
}
function parseResult(value: Json): CoreIdentity {
  const result = authResult.safeParse(value);
  if (result.success) return result.data;
  const failure = z
    .object({ code: z.enum(coreErrorCodes), retry_after: z.number().optional() })
    .safeParse(value);
  if (failure.success) throw new CoreError(failure.data.code, failure.data.retry_after);
  throw new CoreError("not_configured");
}
export function createCoreStore(): CoreStore {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const gate = process.env["ZAI_CORE_RPC_SECRET"];
  if (!url || !key || !gate) throw new CoreError("not_configured");
  const db = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("authorization") === `Bearer ${key}`)
          headers.delete("authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
  return {
    async authenticate(credential, scope) {
      const { data, error } = await db.rpc("zai_core_authenticate", {
        _gate: gate,
        _credential: credential,
        _scope: scope,
      });
      if (error || data === null) throw new CoreError("not_configured");
      return parseResult(data);
    },
    async begin(credential, requestId, model, stream, inputChars) {
      const { data, error } = await db.rpc("zai_core_begin", {
        _gate: gate,
        _credential: credential,
        _request_id: requestId,
        _model: model,
        _stream: stream,
        _input_chars: inputChars,
      });
      if (error || data === null) throw new CoreError("logging_failed");
      parseResult(data);
    },
    async finish(requestId, r) {
      const { error } = await db.rpc("zai_core_finish", {
        _gate: gate,
        _request_id: requestId,
        _status: r.status,
        _error_code: r.errorCode ?? "",
        _http_status: r.httpStatus,
        _latency_ms: r.latencyMs,
        _output_chars: r.outputChars,
      });
      if (error) throw new CoreError("logging_failed");
    },
  };
}
export async function hashSecret(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
