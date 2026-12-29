import { z } from "zod";
import { CORE_MODELS, credentialPattern } from "./contracts";
export const clientPolicySchema = z
  .object({
    scopes: z
      .array(z.enum(["inference:read", "inference:write"]))
      .min(1)
      .max(2),
    models: z.array(z.enum(CORE_MODELS)).min(1).max(CORE_MODELS.length),
    rpm: z.number().int().min(1).max(1000),
    quota: z.number().int().min(1).max(100000),
  })
  .strict();
export const expirySchema = z.string().datetime({ offset: true });
export function validExpiry(value: string, now = Date.now()) {
  const time = Date.parse(value);
  return Number.isFinite(time) && time > now && time <= now + 366 * 86400000;
}
export function storedCredential(value: string | undefined) {
  if (!value || !credentialPattern.test(value))
    throw new Error(
      "The server-only credential is missing or does not meet the service key format. Use Project Settings → Secrets.",
    );
  const [keyId, secret] = value.split(".");
  if (!keyId || !secret) throw new Error("Invalid server credential.");
  return { keyId, secret };
}
export const provisionSchema = clientPolicySchema
  .extend({
    tenant: z.string().regex(/^[a-z0-9-]{2,64}$/),
    app: z.string().regex(/^[a-z0-9-]{2,64}$/),
    expiresAt: expirySchema,
  })
  .strict();
export const rotateSchema = z
  .object({ clientId: z.string().uuid(), expiresAt: expirySchema })
  .strict();
export const manageSchema = z
  .object({
    clientId: z.string().uuid(),
    enabled: z.boolean(),
    revokeKey: z.string().uuid().optional(),
  })
  .strict();
export const tenantSchema = z
  .object({
    tenantId: z.string().uuid(),
    name: z.string().trim().min(1).max(120),
    enabled: z.boolean(),
  })
  .strict();
export const updateClientSchema = clientPolicySchema
  .extend({ clientId: z.string().uuid() })
  .strict();
