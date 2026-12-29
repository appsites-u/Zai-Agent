import { z } from "zod";
import { DEFAULT_MODEL } from "@/lib/ai/provider";

export const CORE_MODELS = [DEFAULT_MODEL] as const;
export const MAX_BODY_BYTES = 131072;
export const inferenceSchema = z
  .object({
    model: z.string().min(1).max(160).default(DEFAULT_MODEL),
    messages: z
      .array(
        z
          .object({
            role: z.enum(["system", "user", "assistant"]),
            content: z.string().min(1).max(16000),
          })
          .strict(),
      )
      .min(1)
      .max(32),
    temperature: z.number().min(0).max(2).default(0.4),
    max_tokens: z.number().int().min(1).max(2048).default(1024),
    stream: z.boolean().default(false),
  })
  .strict()
  .refine(
    (v) => v.messages.reduce((n, m) => n + m.content.length, 0) <= 32000,
    "Message content is too large",
  );
export type InferenceInput = z.infer<typeof inferenceSchema>;
export const credentialPattern = /^zai_[A-Za-z0-9_-]{4,64}\.[A-Za-z0-9_-]{32,128}$/;
export function credentialFrom(request: Request): string | null {
  const match = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "");
  return match?.[1] && credentialPattern.test(match[1]) ? match[1] : null;
}
export function permittedModel(model: string, allowed: readonly string[]) {
  return CORE_MODELS.some((m) => m === model) && allowed.includes(model);
}
export const coreErrorCodes = [
  "invalid_input",
  "unauthorized",
  "forbidden",
  "model_denied",
  "rate_limited",
  "quota_exceeded",
  "not_configured",
  "timeout",
  "provider_error",
  "aborted",
  "logging_failed",
] as const;
export type CoreErrorCode = (typeof coreErrorCodes)[number];
export class CoreError extends Error {
  constructor(
    public code: CoreErrorCode,
    public retryAfter?: number,
  ) {
    super(code);
  }
}
const errors: Record<CoreErrorCode, { status: number; message: string; retryable: boolean }> = {
  invalid_input: {
    status: 400,
    message: "The request does not match the inference contract.",
    retryable: false,
  },
  unauthorized: {
    status: 401,
    message: "A valid service credential is required.",
    retryable: false,
  },
  forbidden: {
    status: 403,
    message: "This client is not permitted to perform this action.",
    retryable: false,
  },
  model_denied: {
    status: 403,
    message: "This model is not available to this client.",
    retryable: false,
  },
  rate_limited: { status: 429, message: "The client request limit was reached.", retryable: true },
  quota_exceeded: { status: 429, message: "The client daily quota was reached.", retryable: true },
  not_configured: { status: 503, message: "The inference service is not ready.", retryable: true },
  timeout: { status: 504, message: "The inference deadline was exceeded.", retryable: true },
  provider_error: {
    status: 502,
    message: "The model provider could not complete the request.",
    retryable: true,
  },
  aborted: { status: 499, message: "The request was cancelled.", retryable: false },
  logging_failed: { status: 503, message: "Request accounting is unavailable.", retryable: true },
};
export function errorContract(error: CoreError, requestId: string) {
  const info = errors[error.code];
  return {
    status: info.status,
    body: {
      request_id: requestId,
      error: { code: error.code, message: info.message, retryable: info.retryable },
    },
  };
}
export function coreHeaders(requestId: string) {
  return new Headers({
    "Cache-Control": "no-store",
    "X-Request-Id": requestId,
    "X-Content-Type-Options": "nosniff",
  });
}
