import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { enforceAccess } from "./workspace.functions";
import {
  provisionSchema,
  rotateSchema,
  manageSchema,
  tenantSchema,
  updateClientSchema,
  storedCredential,
  validExpiry,
} from "./zai-core/admin-schema";
import { hashSecret } from "./zai-core/database.server";
import { getConfiguredProvider } from "./ai/cloudflare";

function checked(error: unknown) {
  if (error)
    throw new Error(
      "ZAI CORE could not complete this operation. Check configuration, permissions, expiry, and key ID availability.",
    );
}
function expiry(value: string) {
  if (!validExpiry(value)) throw new Error("Expiry must be in the future and within 366 days.");
}
export const getCoreAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const s = context.supabase;
    await enforceAccess(s, context.userId, "admin");
    const [tenants, clients, keys, requests, audit, initialized] = await Promise.all([
      s
        .from("zai_core_tenants")
        .select("id,slug,name,enabled,created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(100),
      s
        .from("zai_core_clients")
        .select(
          "id,tenant_id,slug,enabled,scopes,allowed_models,requests_per_minute,daily_quota,created_at",
        )
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(100),
      s.rpc("zai_core_key_metadata"),
      s
        .from("zai_core_requests")
        .select(
          "request_id,tenant_id,client_id,model,stream,status,error_code,http_status,latency_ms,input_chars,output_chars,created_at,finished_at",
        )
        .order("created_at", { ascending: false })
        .order("request_id", { ascending: false })
        .limit(100),
      s
        .from("zai_core_audit")
        .select("id,client_id,action,created_at")
        .order("id", { ascending: false })
        .limit(100),
      s.rpc("zai_core_status"),
    ]);
    for (const result of [tenants, clients, keys, requests, audit, initialized])
      checked(result.error);
    return {
      tenants: tenants.data ?? [],
      clients: clients.data ?? [],
      keys: keys.data ?? [],
      requests: requests.data ?? [],
      audit: audit.data ?? [],
      initialized: initialized.data === true,
      gatePresent: Boolean(process.env["ZAI_CORE_RPC_SECRET"]),
      providerConfigured: getConfiguredProvider() !== null,
      provisioningPresent: Boolean(process.env["ZAI_CORE_SERVICE_KEY"]),
      rotationPresent: Boolean(process.env["ZAI_CORE_ROTATION_KEY"]),
    };
  });
export const initializeCore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await enforceAccess(context.supabase, context.userId, "admin");
    const gate = process.env["ZAI_CORE_RPC_SECRET"];
    if (!gate)
      throw new Error("ZAI_CORE_RPC_SECRET is missing. Add it in Project Settings → Secrets.");
    checked(
      (await context.supabase.rpc("zai_core_initialize", { _gate_hash: await hashSecret(gate) }))
        .error,
    );
    return { ok: true };
  });
export const provisionCore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => provisionSchema.parse(v))
  .handler(async ({ data, context }) => {
    await enforceAccess(context.supabase, context.userId, "admin");
    expiry(data.expiresAt);
    const { keyId, secret } = storedCredential(process.env["ZAI_CORE_SERVICE_KEY"]);
    checked(
      (
        await context.supabase.rpc("zai_core_provision_expiring", {
          _tenant_slug: data.tenant,
          _app_slug: data.app,
          _key_id: keyId,
          _secret_hash: await hashSecret(secret),
          _scopes: data.scopes,
          _models: data.models,
          _rpm: data.rpm,
          _quota: data.quota,
          _expires_at: data.expiresAt,
        })
      ).error,
    );
    return { ok: true };
  });
export const rotateCore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => rotateSchema.parse(v))
  .handler(async ({ data, context }) => {
    await enforceAccess(context.supabase, context.userId, "admin");
    expiry(data.expiresAt);
    const { keyId, secret } = storedCredential(process.env["ZAI_CORE_ROTATION_KEY"]);
    checked(
      (
        await context.supabase.rpc("zai_core_rotate", {
          _client_id: data.clientId,
          _key_id: keyId,
          _secret_hash: await hashSecret(secret),
          _expires_at: data.expiresAt,
        })
      ).error,
    );
    return { ok: true };
  });
export const manageCore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => manageSchema.parse(v))
  .handler(async ({ data, context }) => {
    await enforceAccess(context.supabase, context.userId, "admin");
    checked(
      (
        await context.supabase.rpc("zai_core_manage", {
          _client_id: data.clientId,
          _enabled: data.enabled,
          ...(data.revokeKey ? { _revoke_key: data.revokeKey } : {}),
        })
      ).error,
    );
    return { ok: true };
  });
export const manageCoreTenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => tenantSchema.parse(v))
  .handler(async ({ data, context }) => {
    await enforceAccess(context.supabase, context.userId, "admin");
    checked(
      (
        await context.supabase.rpc("zai_core_tenant_manage", {
          _tenant_id: data.tenantId,
          _name: data.name,
          _enabled: data.enabled,
        })
      ).error,
    );
    return { ok: true };
  });
export const updateCoreClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => updateClientSchema.parse(v))
  .handler(async ({ data, context }) => {
    await enforceAccess(context.supabase, context.userId, "admin");
    checked(
      (
        await context.supabase.rpc("zai_core_client_update", {
          _client_id: data.clientId,
          _scopes: data.scopes,
          _models: data.models,
          _rpm: data.rpm,
          _quota: data.quota,
        })
      ).error,
    );
    return { ok: true };
  });
