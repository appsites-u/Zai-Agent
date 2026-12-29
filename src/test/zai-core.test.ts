import { describe, expect, it, vi } from "vitest";
import { AiError } from "@/lib/ai/errors";
import { DEFAULT_MODEL, type ChatProvider } from "@/lib/ai/provider";
import { createCloudflareProvider, sseToText } from "@/lib/ai/cloudflare";
import { CoreError } from "@/lib/zai-core/contracts";
import { handleCore, type CoreDependencies } from "@/lib/zai-core/handler.server";
import type { CoreIdentity, CoreStore, FinishRecord } from "@/lib/zai-core/database.server";
import { storedCredential, validExpiry } from "@/lib/zai-core/admin-schema";

const credential = `zai_test.${"s".repeat(32)}`;
const identity: CoreIdentity = {
  code: "ok",
  client_id: crypto.randomUUID(),
  tenant_id: crypto.randomUUID(),
  key_id: crypto.randomUUID(),
  allowed_models: [DEFAULT_MODEL],
};
const payload = { model: DEFAULT_MODEL, messages: [{ role: "user", content: "Hello" }] };

function store(overrides: Partial<CoreStore> = {}): CoreStore {
  return {
    authenticate: async () => identity,
    begin: async () => {},
    finish: async () => {},
    ...overrides,
  };
}
function provider(overrides: Partial<ChatProvider> = {}): ChatProvider {
  return {
    name: "test",
    complete: async () => ({ text: "real test reply" }),
    stream: async () =>
      new ReadableStream<string>({
        start(controller) {
          controller.enqueue("real");
          controller.close();
        },
      }),
    ...overrides,
  };
}
function dependencies(
  storeValue: CoreStore,
  providerValue: ChatProvider | null,
  options: Partial<CoreDependencies> = {},
): CoreDependencies {
  return { store: () => storeValue, provider: () => providerValue, ...options };
}
function inferenceRequest(
  body: unknown,
  options: { signal?: AbortSignal; headers?: Record<string, string> } = {},
) {
  return new Request("http://localhost/api/public/v1/inference", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${credential}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
    body: JSON.stringify(body),
    ...(options.signal ? { signal: options.signal } : {}),
  });
}
async function body(response: Response) {
  return (await response.json()) as {
    request_id: string;
    error?: { code: string };
    output_text?: string;
    models?: string[];
  };
}
function streamOf(chunks: string[], failure?: unknown) {
  let index = 0;
  return new ReadableStream<string>({
    pull(controller) {
      const chunk = chunks[index];
      if (chunk !== undefined) {
        index += 1;
        controller.enqueue(chunk);
      } else if (failure) controller.error(failure);
      else controller.close();
    },
  });
}

// These are handler-level integration tests with a real Request/Response and mocked
// persistence/provider boundaries; no production credential or database row is used.
describe("ZAI CORE HTTP contract", () => {
  it("serves dependency-free health without authentication", async () => {
    const response = await handleCore(
      new Request("http://localhost/api/public/v1/health"),
      "health",
      dependencies(store(), null),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await body(response)).request_id).toBe(response.headers.get("x-request-id"));
  });
  it("rejects browser-originated calls and unsupported methods", async () => {
    const crossOrigin = await handleCore(
      new Request("http://localhost/api/public/v1/health", {
        headers: { Origin: "https://example.com" },
      }),
      "health",
      dependencies(store(), null),
    );
    expect(crossOrigin.status).toBe(403);
    const wrongMethod = await handleCore(
      new Request("http://localhost/api/public/v1/models", { method: "POST" }),
      "models",
      dependencies(store(), null),
    );
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.get("allow")).toBe("GET");
  });
  it("fails closed without a service credential", async () => {
    const response = await handleCore(
      new Request("http://localhost/api/public/v1/models"),
      "models",
      dependencies(store(), null),
    );
    expect(response.status).toBe(401);
    expect((await body(response)).error?.code).toBe("unauthorized");
  });
  it("lists only globally and client-allowed models", async () => {
    const scoped = { ...identity, allowed_models: [DEFAULT_MODEL, "@cf/other/model"] };
    const response = await handleCore(
      new Request("http://localhost/api/public/v1/models", {
        headers: { Authorization: `Bearer ${credential}` },
      }),
      "models",
      dependencies(store({ authenticate: async () => scoped }), provider()),
    );
    expect((await body(response)).models).toEqual([DEFAULT_MODEL]);
  });
  it("returns a safe not-configured readiness error", async () => {
    const response = await handleCore(
      new Request("http://localhost/api/public/v1/ready", {
        headers: { Authorization: `Bearer ${credential}` },
      }),
      "ready",
      dependencies(store(), null),
    );
    expect(response.status).toBe(503);
    expect((await body(response)).error?.code).toBe("not_configured");
  });
  it("rejects malformed and oversized input", async () => {
    const wrongType = await handleCore(
      new Request("http://localhost/api/public/v1/inference", {
        method: "POST",
        headers: { Authorization: `Bearer ${credential}` },
        body: "{}",
      }),
      "inference",
      dependencies(store(), provider()),
    );
    expect(wrongType.status).toBe(400);
    const unknownField = await handleCore(
      inferenceRequest({ ...payload, agent_id: crypto.randomUUID() }),
      "inference",
      dependencies(store(), provider()),
    );
    expect(unknownField.status).toBe(400);
    const oversized = await handleCore(
      inferenceRequest(payload, { headers: { "Content-Length": String(200000) } }),
      "inference",
      dependencies(store(), provider()),
    );
    expect(oversized.status).toBe(400);
  });
  it("denies a model outside the client allowlist", async () => {
    const response = await handleCore(
      inferenceRequest({ ...payload, model: "@cf/other/model" }),
      "inference",
      dependencies(store(), provider()),
    );
    expect(response.status).toBe(403);
    expect((await body(response)).error?.code).toBe("model_denied");
  });
  it("returns rate-limit and quota errors with retry metadata", async () => {
    const limited = await handleCore(
      inferenceRequest(payload),
      "inference",
      dependencies(
        store({
          begin: async () => {
            throw new CoreError("rate_limited", 12);
          },
        }),
        provider(),
      ),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("12");
    const quota = await handleCore(
      inferenceRequest(payload),
      "inference",
      dependencies(
        store({
          begin: async () => {
            throw new CoreError("quota_exceeded", 30);
          },
        }),
        provider(),
      ),
    );
    expect(quota.status).toBe(429);
    expect((await body(quota)).error?.code).toBe("quota_exceeded");
  });
  it("completes JSON inference and records terminal accounting", async () => {
    const finish = vi.fn<CoreStore["finish"]>(async () => {});
    const begin = vi.fn<CoreStore["begin"]>(async () => {});
    const response = await handleCore(
      inferenceRequest(payload),
      "inference",
      dependencies(store({ begin, finish }), provider()),
    );
    expect(response.status).toBe(200);
    expect((await body(response)).output_text).toBe("real test reply");
    expect(begin).toHaveBeenCalledWith(credential, expect.any(String), DEFAULT_MODEL, false, 5);
    expect(finish).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: "succeeded", outputChars: 15 }),
    );
  });
  it("does not expose provider details or invent a reply", async () => {
    const finish = vi.fn<CoreStore["finish"]>(async () => {});
    const response = await handleCore(
      inferenceRequest(payload),
      "inference",
      dependencies(
        store({ finish }),
        provider({
          complete: async () => {
            throw new AiError("auth_failed", "sensitive upstream detail");
          },
        }),
      ),
    );
    expect(response.status).toBe(502);
    const result = await body(response);
    expect(result.error?.code).toBe("provider_error");
    expect(JSON.stringify(result)).not.toContain("sensitive upstream detail");
    expect(finish).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: "failed", errorCode: "provider_error" }),
    );
  });
  it("maps provider timeout and rate-limit failures", async () => {
    const timeout = await handleCore(
      inferenceRequest(payload),
      "inference",
      dependencies(
        store(),
        provider({
          complete: async () => {
            throw new AiError("timeout", "timeout");
          },
        }),
      ),
    );
    expect(timeout.status).toBe(504);
    const limited = await handleCore(
      inferenceRequest(payload),
      "inference",
      dependencies(
        store(),
        provider({
          complete: async () => {
            throw new AiError("rate_limited", "limited");
          },
        }),
      ),
    );
    expect(limited.status).toBe(429);
  });
  it("fails safely when terminal accounting is unavailable", async () => {
    const response = await handleCore(
      inferenceRequest(payload),
      "inference",
      dependencies(
        store({
          finish: async () => {
            throw new CoreError("logging_failed");
          },
        }),
        provider(),
      ),
    );
    expect(response.status).toBe(503);
    expect((await body(response)).error?.code).toBe("logging_failed");
  });
  it("aborts a non-streaming request and records the abort", async () => {
    const controller = new AbortController();
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const finish = vi.fn<CoreStore["finish"]>(async () => {});
    const pending = handleCore(
      inferenceRequest(payload, { signal: controller.signal }),
      "inference",
      dependencies(
        store({ finish }),
        provider({
          complete: () => {
            markStarted();
            return new Promise(() => {});
          },
        }),
      ),
    );
    await started;
    controller.abort();
    const response = await pending;
    expect(response.status).toBe(499);
    expect(finish).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: "aborted", errorCode: "aborted" }),
    );
  });
  it("enforces the total inference deadline", async () => {
    const response = await handleCore(
      inferenceRequest(payload),
      "inference",
      dependencies(store(), provider({ complete: () => new Promise(() => {}) }), { timeoutMs: 5 }),
    );
    expect(response.status).toBe(504);
    expect((await body(response)).error?.code).toBe("timeout");
  });
});

describe("ZAI CORE streaming", () => {
  it("emits genuine provider deltas followed by completion", async () => {
    const finish = vi.fn<CoreStore["finish"]>(async () => {});
    const response = await handleCore(
      inferenceRequest({ ...payload, stream: true }),
      "inference",
      dependencies(store({ finish }), provider({ stream: async () => streamOf(["Hel", "lo"]) })),
    );
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const text = await response.text();
    expect(text.indexOf("response.created")).toBeLessThan(
      text.indexOf("response.output_text.delta"),
    );
    expect(text).toContain('"delta":"Hel"');
    expect(text).toContain('"delta":"lo"');
    expect(text).toContain("response.completed");
    expect(finish).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: "succeeded", outputChars: 5 }),
    );
  });
  it("emits a failed event for an empty or broken upstream stream", async () => {
    const empty = await handleCore(
      inferenceRequest({ ...payload, stream: true }),
      "inference",
      dependencies(store(), provider({ stream: async () => streamOf([]) })),
    );
    expect(await empty.text()).toContain("response.failed");
    const finish = vi.fn<CoreStore["finish"]>(async () => {});
    const broken = await handleCore(
      inferenceRequest({ ...payload, stream: true }),
      "inference",
      dependencies(
        store({ finish }),
        provider({ stream: async () => streamOf(["partial"], new Error("upstream")) }),
      ),
    );
    expect(await broken.text()).toContain("response.failed");
    expect(finish).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: "failed", outputChars: 7 }),
    );
  });
  it("enforces an idle stream deadline", async () => {
    const pending = new ReadableStream<string>({ pull: () => new Promise<void>(() => {}) });
    const response = await handleCore(
      inferenceRequest({ ...payload, stream: true }),
      "inference",
      dependencies(store(), provider({ stream: async () => pending }), { idleMs: 5 }),
    );
    expect(await response.text()).toContain("response.failed");
  });
  it("finalizes an aborted stream when the consumer cancels", async () => {
    const finish = vi.fn<CoreStore["finish"]>(async () => {});
    const response = await handleCore(
      inferenceRequest({ ...payload, stream: true }),
      "inference",
      dependencies(
        store({ finish }),
        provider({
          stream: async () =>
            new ReadableStream<string>({
              start(controller) {
                controller.enqueue("a");
              },
            }),
        }),
      ),
    );
    if (!response.body) throw new Error("Expected a response stream");
    const reader = response.body.getReader();
    await reader.read();
    await reader.read();
    await reader.cancel();
    await vi.waitFor(() =>
      expect(finish).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ status: "aborted", errorCode: "aborted" }),
      ),
    );
  });
});

describe("ZAI CORE credential and provider helpers", () => {
  it("validates key format and expiry without persisting raw secrets", () => {
    expect(storedCredential(credential)).toEqual({ keyId: "zai_test", secret: "s".repeat(32) });
    expect(() => storedCredential("not-a-service-key")).toThrow();
    expect(validExpiry(new Date(Date.now() + 86400000).toISOString())).toBe(true);
    expect(validExpiry(new Date(Date.now() - 86400000).toISOString())).toBe(false);
  });
  it("parses real SSE chunks into text deltas", async () => {
    const bytes = new TextEncoder().encode(
      'data: {"response":"Hel"}\n\ndata: {"choices":[{"delta":{"content":"lo"}}]}\n\ndata: [DONE]\n\n',
    );
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
    const reader = stream.pipeThrough(sseToText()).getReader();
    let text = "";
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      text += next.value;
    }
    expect(text).toBe("Hello");
  });
  it("does not send a fabricated Cloudflare completion on empty responses", async () => {
    const cloudflare = createCloudflareProvider(
      { accountId: "account", apiToken: "token" },
      async () => new Response(JSON.stringify({ success: true, result: {} })),
    );
    await expect(cloudflare.complete({ model: DEFAULT_MODEL, messages: [] })).rejects.toMatchObject(
      { code: "provider_error" },
    );
  });
});
