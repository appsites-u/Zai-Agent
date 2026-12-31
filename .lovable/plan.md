# ZAI CORE Stage 1: initialization and first credential

## Verified starting point

- Target revision `eeb7630811d68a5812fd031d0f0d3194e205977f`; the checkout is clean at that revision. This plan makes no source, schema, data, settings, secret, or deployment changes.
- Live read-only metadata shows 0 config rows, tenants, clients, keys, active keys, requests, running requests, rate-limit rows, and ZAI CORE audit rows.
- All seven `zai_core_*` tables have RLS. Tenants, clients, requests, and audit have admin-read policies; config, keys, and rate limits have no direct table policies.
- Migrations are ordered `0000_migration.sql` (workspace), `0001_zai_core_isolated_inference.sql` (isolated tables/RLS/RPCs), then `0002_zai_core_lifecycle_hardening.sql` (hardened lifecycle functions). Live function metadata confirms the hardened functions exist.
- Admin entry point: signed-in admin-only `/core`. Public routes: `GET /api/public/v1/health`, `GET /ready`, `GET /models`, and `POST /inference` under `/api/public/v1/`.
- Existing API tests use real `Request`/`Response` objects with mocked store/provider boundaries; they do not prove live initialization, provisioning, or inference. No secret or environment-variable values were read in this pass.

## Current mechanism and data model

```text
Admin -> /core -> initializeCore -> zai_core_initialize -> config + audit
Owner secret -> ZAI_CORE_SERVICE_KEY -> provisionCore
             -> zai_core_provision_expiring -> tenant -> client -> key + audit
Consumer -> Bearer credential -> public/v1 -> authenticate/begin -> provider -> finish
```

### Initialization

1. `/core` calls `initializeCore`; `requireSupabaseAuth` and `enforceAccess(..., "admin")` protect it. The server reads `ZAI_CORE_RPC_SECRET`, SHA-256 hashes it, and calls `zai_core_initialize`; the browser never supplies the gate/hash.
2. The RPC requires admin and a lowercase 64-character hexadecimal hash. It inserts the singleton `zai_core_config` row with `on conflict do nothing`, requires the stored hash to match, and inserts `core.initialize` audit. Config and audit commit or roll back together in one function transaction.
3. Repeating with the same gate succeeds but adds another audit row, so it is not audit-idempotent. A different gate raises `Configuration mismatch`; do not retry as if successful.
4. Initialization creates no tenant, client, service key, request, or external connection. `zai_core_status` is the admin-only existence check.

### First tenant/client/key

- Tenant: unique slug, display name, enabled flag. Client: belongs to one tenant; tenant-unique app slug, enabled flag, scopes, model allowlist, RPM and daily quota. Key: belongs to one client; public key ID, secret hash, expiry, revocation and last-used timestamps.
- Use owner-selected slugs for the explicitly approved consumer. Do not connect Zynta in Stage 1. Stop if target slugs already exist unless an update is separately approved.
- `provisionCore` validates input, reads `ZAI_CORE_SERVICE_KEY`, splits public key ID/secret, hashes only the secret, and calls `zai_core_provision_expiring` with explicit expiry.
- That RPC requires admin, validates all fields, creates/updates tenant and client, inserts and verifies the key, and writes `client.provision` audit atomically. The older `zai_core_provision` wrapper defaults to 90 days and is deprecated; do not use it.
- Rotation uses `ZAI_CORE_ROTATION_KEY`, `rotateCore`, and `zai_core_rotate`, leaving the old key active for overlap. After the consumer moves and the new key is verified, `manageCore` revokes the old key. Client/tenant disable controls provide non-destructive shutdown.

## Configuration and credential rules

| Input | Class | Validation/use |
|---|---|---|
| `ZAI_CORE_RPC_SECRET` | Secret, server-only | Required for initialization/RPCs; only SHA-256 hash is stored. |
| `ZAI_CORE_SERVICE_KEY` | Secret, server-only | Full `zai_<keyId>.<secret>` credential; provisioning only. |
| `ZAI_CORE_ROTATION_KEY` | Secret, server-only | Full replacement credential; rotation only. |
| `CLOUDFLARE_ACCOUNT_ID`/`CLOUDFARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`/`CLOUDFARE_ACCOUNT_API` | Server-only provider config | Needed for readiness/inference, not initialization; existing aliases remain supported. |
| Tenant/app slugs | Non-secret | Lowercase letters, digits, hyphens; 2–64 chars. |
| Scopes | Non-secret policy | Only `inference:read`/`inference:write`; at least one; grant least privilege. |
| Models | Non-secret policy | Currently only `@cf/meta/llama-3.1-8b-instruct`; client/global allowlists intersect. |
| `rpm`, `quota` | Non-secret policy | Integers; RPM 1–1000, daily quota 1–100000; start conservatively. |
| `expiresAt` | Non-secret policy | Future timestamp, no more than 366 days ahead. |

Generate a cryptographically random secret of at least 32 random bytes, URL-safe encoded, with a unique `zai_` key ID. Use the owner’s approved secret-management workflow and, when authorized, Lovable **Project Settings → Secrets**. Never put credentials in chat, source, browser code, tickets, screenshots, or logs.

There is deliberately **no one-time display or raw-credential retrieval** in the current implementation. Admin functions return metadata/booleans only; raw credentials and hashes are not returned. Retrieval is only from the owner/future consumer’s server-side secret store. A one-time reveal would require a separate security-reviewed feature. No service-role key is required.

## Security controls to preserve

- Keep server-side admin checks and RLS. Do not grant direct access to config, key, or rate-limit tables.
- Public inference requires the internal gate plus a valid, unexpired, unrevoked credential, enabled tenant/client, and scope. Tenant/client identity is derived from the key; callers cannot select a tenant.
- `zai_core_begin` rechecks state, scope, and model, then atomically creates the request and increments fixed-window per-minute/UTC-daily counters under a client row lock. Quota is consumed at begin, including later provider failures. Window-boundary bursts remain a known limitation.
- Preserve the 128 KiB body cap, bounded messages/content, strict schema, model/token/temperature limits, request IDs, `no-store`, safe errors, no browser CORS, and Origin rejection.
- Accounting stores attribution/model/stream/status/safe error/HTTP/latency/character counts, never prompts or completions. Lifecycle audit does not contain inference content.
- `zai_core_authenticate` updates `last_used_at`; authenticated `ready` and `models` are therefore not strictly read-only database operations despite using GET.

## Staged execution (future, separately authorized)

### 0. Read-only preflight

Confirm revision, clean tree, applied `0000`–`0002`, live functions/RLS, and the empty state above. Confirm an existing admin session; never create/promote users. Obtain approval for slugs, scopes, model, expiry, RPM, and quota. Confirm required configuration only as presence booleans in that future pass. Stop on schema mismatch, unexpected core rows, non-admin session, existing target slugs, or missing configuration.

### 1. Initialize only

From `/core`, click **Initialize ZAI CORE**. Do not create a credential or call the deprecated provisioning wrapper. Expected: one config row, admin `zai_core_status() = true`, one new `core.initialize` audit row; tenants/clients/keys/requests remain zero. Verify with aggregate reads and the admin screen; never select/display `gate_hash`. Stop on missing/invalid gate, `Configuration mismatch`, unexpected config count, or any tenant/client/key. If the response is lost, inspect before retrying.

### 2. Prepare the first credential

Only after initialization and explicit owner approval, generate the high-entropy credential outside chat and save it as `ZAI_CORE_SERVICE_KEY` through the secure Secrets form. Keep the consumer disconnected. Refresh `/core` and confirm only the provisioning-present boolean. Stop if absent or format-invalid; never work around this with logs, chat hashing, or browser variables.

### 3. Provision the first tenant/client/key

Submit the approved tenant/app slugs, explicit expiry, least-privilege scopes, default model, and approved limits using **Provision from saved credential**. Expected: exactly one tenant, one associated client, one unexpired/unrevoked associated key, and `client.provision` audit; no raw credential/hash in UI. Verify metadata only: enabled state, scopes, model, limits, key ID, expiry, and associations; requests remain zero until intentional testing. Stop on `Invalid client`, `Key ID unavailable`, permission errors, or unexpected associations. Inspect before retrying; exact retries can add audit rows.

### 4. Later rotation/revocation

After a separately approved consumer is working, save `ZAI_CORE_ROTATION_KEY`, rotate with a new expiry, move the consumer, verify the new credential, then revoke the old key. Verify old fails and new succeeds. Disable client/tenant for immediate non-destructive shutdown; never delete history as rollback.

## Post-initialization authenticated test plan (future; not executed now)

1. **Readiness/models:** with the provisioned credential, `GET /ready` should return 200, `database: "ok"`, `provider_configured: true`; `GET /models` should return 200 and only the allowlisted model. Invalid credential should return 401; Origin-bearing requests 403. Record expected `last_used_at` changes.
2. **Controlled JSON inference:** with explicit approval, send one minimal `POST /inference` using the default model, short user message, `stream: false`, and small token limit. Expect 200, request ID, and non-empty provider text. Verify one `succeeded` request row with HTTP 200, latency, and character counts; confirm no prompt/completion storage.
3. **Controlled SSE:** separately approve one `stream: true` request. Expect `response.created`, real `response.output_text.delta` events, and `response.completed`; verify terminal accounting/output chars. Mocked SSE tests are not live provider proof.
4. **Validation/denial:** malformed input, over-limit payload, and non-allowlisted model should produce safe 400/403 errors without a provider call. Rate/quota tests consume real allowance; use a separately approved test client or limits, never silently exhaust the first client.
5. **Accounting/audit:** compare request counts, statuses/errors/HTTP/latency and rate counters before/after controlled calls. Expect lifecycle actions in `zai_core_audit`; inference is in request accounting, not lifecycle audit.
6. **Tenant isolation:** verify request tenant/client/key derive from the authenticated credential and no caller-selected tenant is accepted. A true cross-tenant negative test needs a second, separately authorized test tenant/client; do not create one in Stage 1. Mocked tests do not prove live RLS isolation.

## Failure, rollback, and recovery

- Initialization and provisioning are atomic within their RPCs. Do not repair failures with manual SQL; inspect first and use the supported migration workflow only if a new function is genuinely required.
- After a lost/ambiguous response, inspect metadata before retrying; never generate a replacement key merely because the first response was ambiguous.
- There is no current self-service gate-hash rotation: a different gate fails initialization. Confirm the gate is stable before Stage 1; gate recovery needs a separately reviewed schema/function change.
- A worker crash can leave a request `running`; there is no automatic reconciler, and `zai_core_finish` does not report whether it updated a row. Stop and investigate unexpected running rows rather than inventing terminal statuses. Reconciliation is future hardening.
- If a credential is exposed, revoke the key immediately and disable the client if needed; preserve audit/history and rotate only through the approved secret workflow.

## Verification boundary

Verified now: source/migration structure, live empty state, RLS/function metadata, route entry points, admin/provisioning code paths, and mocked contract coverage. Not verified or attempted: initialization, credential generation/provisioning, authenticated readiness/models, live inference/SSE, quota consumption, live tenant isolation, rotation/revocation, or any external consumer. Execution waits for review and explicit authorization of each state-changing stage.
