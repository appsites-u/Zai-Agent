import { AiError } from "@/lib/ai/errors";
import type { ChatProvider } from "@/lib/ai/provider";
import {
  CoreError,
  coreHeaders,
  credentialFrom,
  errorContract,
  inferenceSchema,
  MAX_BODY_BYTES,
  permittedModel,
} from "./contracts";
import type { CoreStore, FinishRecord } from "./database.server";

export interface CoreDependencies {
  store: () => CoreStore;
  provider: () => ChatProvider | null;
  timeoutMs?: number;
  idleMs?: number;
  bodyMs?: number;
}
function safeError(e: unknown, timedOut = false): CoreError {
  if (timedOut) return new CoreError("timeout");
  if (e instanceof CoreError) return e;
  if (e instanceof AiError && e.code === "timeout") return new CoreError("timeout");
  if (e instanceof AiError && e.code === "rate_limited") return new CoreError("rate_limited", 60);
  if (e instanceof AiError && e.code === "aborted") return new CoreError("aborted");
  return new CoreError("provider_error");
}
function failure(e: CoreError, id: string) {
  const contract = errorContract(e, id);
  const headers = coreHeaders(id);
  if (e.retryAfter) headers.set("Retry-After", String(e.retryAfter));
  return Response.json(contract.body, { status: contract.status, headers });
}
/** Races work against a signal even if a provider ignores cancellation. */
function abortable<T>(work: Promise<T>, signal: AbortSignal, error: () => CoreError): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(error());
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
async function deadline<T>(
  work: Promise<T>,
  ms: number,
  code: "timeout" | "logging_failed",
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new CoreError(code)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
async function boundedJson(request: Request, ms: number) {
  if (
    request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json"
  )
    throw new CoreError("invalid_input");
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES))
    throw new CoreError("invalid_input");
  const reader = request.body?.getReader();
  if (!reader) throw new CoreError("invalid_input");
  const read = async () => {
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const next = await abortable(reader.read(), request.signal, () => new CoreError("aborted"));
      if (next.done) break;
      size += next.value.byteLength;
      if (size > MAX_BODY_BYTES) throw new CoreError("invalid_input");
      chunks.push(next.value);
    }
    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try {
      return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)) as unknown;
    } catch {
      throw new CoreError("invalid_input");
    }
  };
  try {
    return await deadline(read(), ms, "timeout");
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
function finishStatus(error: CoreError): FinishRecord["status"] {
  return error.code === "timeout" ? "timed_out" : error.code === "aborted" ? "aborted" : "failed";
}
export async function handleCore(
  request: Request,
  action: "health" | "ready" | "models" | "inference",
  deps: CoreDependencies,
): Promise<Response> {
  const id = crypto.randomUUID();
  const headers = coreHeaders(id);
  if (request.headers.has("origin")) return failure(new CoreError("forbidden"), id);
  if (request.method !== (action === "inference" ? "POST" : "GET")) {
    headers.set("Allow", action === "inference" ? "POST" : "GET");
    return new Response(null, { status: 405, headers });
  }
  if (action === "health")
    return Response.json(
      { status: "ok", service: "ZAI CORE", version: "v1", request_id: id },
      { headers },
    );
  try {
    if (request.signal.aborted) throw new CoreError("aborted");
    const credential = credentialFrom(request);
    if (!credential) throw new CoreError("unauthorized");
    const store = deps.store();
    const identity = await deadline(
      store.authenticate(credential, action === "inference" ? "inference:write" : "inference:read"),
      10000,
      "logging_failed",
    );
    if (action === "models")
      return Response.json(
        {
          request_id: id,
          models: identity.allowed_models.filter((model) =>
            permittedModel(model, identity.allowed_models),
          ),
        },
        { headers },
      );
    const provider = deps.provider();
    if (!provider) throw new CoreError("not_configured");
    if (action === "ready")
      return Response.json(
        { request_id: id, status: "ready", provider_configured: true, database: "ok" },
        { headers },
      );
    const parsed = inferenceSchema.safeParse(await boundedJson(request, deps.bodyMs ?? 10000));
    if (!parsed.success) throw new CoreError("invalid_input");
    const input = parsed.data;
    if (!permittedModel(input.model, identity.allowed_models)) throw new CoreError("model_denied");
    if (request.signal.aborted) throw new CoreError("aborted");
    await deadline(
      store.begin(
        credential,
        id,
        input.model,
        input.stream,
        input.messages.reduce((n, m) => n + m.content.length, 0),
      ),
      10000,
      "logging_failed",
    );
    const started = Date.now();
    const ctl = new AbortController();
    let timedOut = false;
    let cancelled = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctl.abort();
    }, deps.timeoutMs ?? 60000);
    const onAbort = () => ctl.abort();
    request.signal.addEventListener("abort", onAbort, { once: true });
    if (request.signal.aborted) ctl.abort();
    const cleanup = () => {
      clearTimeout(timer);
      request.signal.removeEventListener("abort", onAbort);
    };
    let finalization: Promise<void> | undefined;
    const finish = (r: Omit<FinishRecord, "latencyMs">) => {
      // One durable terminal accounting attempt; never report completed if it fails.
      finalization ??= deadline(
        store.finish(id, { ...r, latencyMs: Date.now() - started }),
        5000,
        "logging_failed",
      ).finally(cleanup);
      return finalization;
    };
    const abortError = () => new CoreError(timedOut ? "timeout" : "aborted");
    const args = {
      model: input.model,
      messages: input.messages,
      temperature: input.temperature,
      maxTokens: input.max_tokens,
      timeoutMs: deps.timeoutMs ?? 60000,
      signal: ctl.signal,
    };
    const recordFailure = async (e: unknown, outputChars: number) => {
      let err = safeError(e, timedOut);
      try {
        await finish({
          status: finishStatus(err),
          errorCode: err.code,
          httpStatus: errorContract(err, id).status,
          outputChars,
        });
      } catch {
        err = new CoreError("logging_failed");
      }
      return err;
    };
    if (!input.stream) {
      try {
        const result = await abortable(provider.complete(args), ctl.signal, abortError);
        if (ctl.signal.aborted) throw abortError();
        if (!result.text.trim() || result.text.length > 200000)
          throw new CoreError("provider_error");
        await finish({
          status: "succeeded",
          errorCode: null,
          httpStatus: 200,
          outputChars: result.text.length,
        });
        return Response.json(
          { request_id: id, model: input.model, output_text: result.text },
          { headers },
        );
      } catch (e) {
        ctl.abort();
        return failure(await recordFailure(e, 0), id);
      } finally {
        cleanup();
      }
    }
    let upstream: ReadableStream<string>;
    try {
      const pending = provider.stream(args);
      // A late upstream response after timeout/disconnect must also be cancelled.
      void pending.then(
        (stream) => {
          if (ctl.signal.aborted) void stream.cancel().catch(() => {});
        },
        () => {},
      );
      upstream = await abortable(pending, ctl.signal, abortError);
      if (ctl.signal.aborted) throw abortError();
    } catch (e) {
      ctl.abort();
      return failure(await recordFailure(e, 0), id);
    }
    const reader = upstream.getReader();
    const encoder = new TextEncoder();
    let outputChars = 0;
    const frame = (event: string, body: object) =>
      encoder.encode(`event: ${event}\ndata: ${JSON.stringify({ request_id: id, ...body })}\n\n`);
    const cancelUpstream = () => {
      ctl.abort();
      void reader.cancel().catch(() => {});
    };
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(frame("response.created", { model: input.model }));
      },
      async pull(controller) {
        try {
          const next = await deadline(
            abortable(reader.read(), ctl.signal, abortError),
            deps.idleMs ?? 15000,
            "timeout",
          );
          if (cancelled) return;
          if (ctl.signal.aborted) throw abortError();
          if (next.done) {
            if (!outputChars) throw new CoreError("provider_error");
            await finish({ status: "succeeded", errorCode: null, httpStatus: 200, outputChars });
            if (!cancelled) {
              controller.enqueue(
                frame("response.completed", { model: input.model, output_chars: outputChars }),
              );
              controller.close();
            }
            reader.releaseLock();
            return;
          }
          if (outputChars + next.value.length > 200000) throw new CoreError("provider_error");
          outputChars += next.value.length;
          controller.enqueue(frame("response.output_text.delta", { delta: next.value }));
        } catch (e) {
          if (cancelled) return;
          const err = safeError(e, timedOut);
          cancelUpstream();
          const terminal = await recordFailure(err, outputChars);
          if (!cancelled) {
            controller.enqueue(
              frame("response.failed", { error: errorContract(terminal, id).body.error }),
            );
            controller.close();
          }
          reader.releaseLock();
          cleanup();
        }
      },
      async cancel() {
        cancelled = true;
        cancelUpstream();
        try {
          await finish({ status: "aborted", errorCode: "aborted", httpStatus: 499, outputChars });
        } finally {
          cleanup();
        }
      },
    });
    // Ensure disconnect/total timeout terminates upstream even when downstream stops reading.
    ctl.signal.addEventListener(
      "abort",
      () => {
        if (!timedOut && !request.signal.aborted && !cancelled) return;
        void reader.cancel().catch(() => {});
        const err = abortError();
        void finish({
          status: finishStatus(err),
          errorCode: err.code,
          httpStatus: errorContract(err, id).status,
          outputChars,
        }).catch(() => {});
      },
      { once: true },
    );
    headers.set("Content-Type", "text/event-stream; charset=utf-8");
    return new Response(stream, { headers });
  } catch (e) {
    return failure(safeError(e), id);
  }
}
