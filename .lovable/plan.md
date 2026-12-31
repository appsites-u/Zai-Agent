# ZAI CORE Stage 1: initialization and first credential

## Verified starting point

- Target revision: `eeb7630811d68a5812fd031d0f0d3194e205977f`. The checkout is clean at that revision; no source, schema, data, settings, secrets, or deployment changes are part of this plan.
- Live read-only metadata currently shows 0 configuration rows, tenants, clients, keys, active keys, requests, running requests, rate-limit rows, and ZAI CORE audit rows.
- All seven `zai_core_*` tables have RLS enabled. Tenants, clients, requests, and audit have admin-read policies; config, client keys, and rate limits have no direct table policies.
- Migration order is `0000_migration.sql` (existing workspace), `0001_zai_core_isolated_inference.sql` (isolated tables, grants, RLS, and initial RPCs), then `0002_zai_core_lifecycle_hardening.sql` (hardened initialization/authentication/accounting and expiry, rotation, tenant, and client-policy functions). Live function metadata confirms the hardened functions exist.
- The existing admin entry point is the signed-in admin-only `/core` page. The four public routes are `GET /api/public/v1/health`, `GET /ready`, `GET /models`, and `POST /inference` under `/api/public/v1/`.
- Existing API tests use real `Request`/`Response` objects with mocked store/provider boundaries. They are not evidence of live initialization, database provisioning, or provider inference.
- No secret or environment-variable values were read in this planning pass.

## Existing mechanism and intended data model

```text
Admin -> /core -> initializeCore -> zai_core_initialize -> config + audit
Owner secret -> ZAI_CORE_SERVICE_KEY -> provisionCore
             -> zai_core_provision_expiring -> tenant -> client -> key + audit
Consumer -> Bearer credential -> public/v1 route
         -> authenticate/begin -> Cloudflare provider -> finish/accounting
```

### Initialization

1. `CoreAdminPage` calls the `initializeCore` server function. `requireSupabaseAuth` and `enforceAccess(..., "admin")` protect it; the browser never supplies the gate or gate hash.
2. The server reads `ZAI_CORE_RPC_SECRET`, hashes it with SHA-256, and calls `zai_core_initialize`. The function requires an admin and a lowercase 64-character hexadecimal hash.
3. `zai_core_initialize` inserts the singleton `zai_core_config` row with `on conflict do nothing`, then requires the stored hash to equal the supplied hash and inserts a `core.initialize` audit row. The function is one atomic database transaction: config and audit commit together or roll back together.
4. Repeating initialization with the same gate succeeds but adds another audit row, so it is not audit-idempotent. A different gate raises `Configuration mismatch` and must not be treated as a retryable success.
5. Initialization creates no tenant, client, service key, request, or external connection. `zai_core_status` is the admin-only existence check.

### First tenant, client, and key

- A tenant has a unique slug, display name, and enabled flag. A client belongs to one tenant, has a tenant-unique app slug, enabled flag, scopes, model allowlist, per-minute limit, and daily quota. A key belongs to one client and stores a public key ID, secret hash, expiry, revocation time, and last-used time.
- Use the owner-selected slugs for the explicitly approved consumer. Do not create or connect Zynta in Stage 1. Stop if the intended tenant/app slugs already exist unless an update is separately approved.
- `provisionCore` validates the form, reads the full credential from `ZAI_CORE_SERVICE_KEY`, splits its public key ID and secret, hashes only the secret, and calls `zai_core_provision_expiring` with an explicit expiry.
- The RPC requires admin, validates all fields, creates or updates the tenant and client, inserts the key, verifies its association/hash/expiry, and writes `client.provision` audit. It is atomic. The older `zai_core_provision` wrapper defaults to 90 days and is deprecated; do not use it for the first client.
- Rotation uses `ZAI_CORE_ROTATION_KEY`, `rotateCore`, and `zai_core_rotate`; it adds a new key without revoking the old one. After the consumer is moved and the new key is verified, `manageCore` revokes the old key. Client/tenant disable controls provide non-destructive access shutdown.

## Configuration and credential rules

| Input | Classification | Rule |
|---|---|---|
| `ZAI_CORE_RPC_SECRET` | Secret, server-only | Required for initialization and RPC authentication; only its SHA-256 hash is stored in config. |
| `ZAI_CORE_SERVICE_KEY` | Secret, server-only | Full `zai_<keyId>.<secret>` credential; required only for provisioning. |
| `ZAI_CORE_ROTATION_KEY` | Secret, server-only | Full replacement credential; required only for rotation. |
| `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` / `CLOUDFARE_ACCOUNT_API` | Server-only provider configuration | Required for provider readiness/inference, not for initialization. Existing aliases remain supported. |
| Tenant and app slugs | Non-secret configuration | Lowercase letters, digits, and hyphens; 2–64 characters. |
| Scopes | Non-secret policy | Only `inference:read` and `inference:write`; at least one, no nulls. Grant only scopes the consumer needs. |
| Models | Non-secret policy | Currently only `@cf/meta/llama-3.1-8b-instruct`; the client allowlist is intersected with the global allowlist. |
| `rpm`, `quota` | Non-secret policy | Integers; RPM 1–1000 and daily quota 1–100000. Start conservatively and record the chosen values. |
| `expiresAt` | Non-secret policy | Valid future timestamp, no more than 366 days ahead. |

The credential should contain a cryptographically random secret of at least 32 random bytes, encoded with URL-safe characters, and a unique `zai_` key ID. Generate and store it through the owner’s approved secret-management workflow, then add it in Lovable **Project Settings → Secrets** when provisioning is authorized. Never paste it into chat, source, browser code, tickets, screenshots, or logs.

The current implementation deliberately has **no one-time display or raw-credential retrieval**. Admin functions return metadata and booleans only; raw credentials and hashes are not returned. The owner and the future consumer’s server-side secret store are the retrieval locations. A one-time reveal would be a separate security-reviewed feature and is not part of this plan. No service-role key is required or proposed.

## Security and abuse controls to preserve

- Keep server-side role checks in every admin server function and the existing RLS policies. Do not grant direct access to config, key, or rate-limit tables.
- Public inference RPCs remain callable only through the internal gate plus a valid, unexpired, unrevoked credential, enabled tenant/client, and required scope. Tenant and client identity come from the key; callers cannot supply a tenant ID.
- `zai_core_begin` rechecks tenant/client/key state, model allowlist, and scope, then atomically creates the request and increments fixed-window per-minute and UTC-daily counters under a client row lock. Requests consume quota at begin, including later provider failures. Fixed-window boundary bursts remain a documented limitation.
- Preserve the 128 KiB body cap, bounded message count/content, strict JSON schema, model/token/temperature limits, request IDs, `no-store`, safe error codes, no browser CORS, and Origin rejection.
- Request accounting stores attribution, model, stream flag, status, safe error, HTTP status, latency, and character counts—not prompts or completions. Admin audit records lifecycle actions, not inference content.
- `zai_core_authenticate` updates `last_used_at`; therefore authenticated `ready` and `models` are not strictly read-only database operations even though they use GET.

## Staged execution sequence (future, separately authorized)

### Stage 0 — preflight, read-only

1. Confirm the target revision, clean tree, applied `0000`–`0002` migrations, live hardened functions, RLS, and the empty ZAI CORE state above.
2. Confirm the operator is an existing admin through the normal application session. Do not create or promote users.
3. Confirm the intended tenant/app slugs, scopes, model, expiry, RPM, and quota are approved. Confirm the internal gate and provider configuration only as presence booleans in the future execution pass; never print values.
4. Stop on any schema/function mismatch, unexpected core rows, non-admin session, existing target slugs, or missing required configuration.

### Stage 1 — initialize only

1. From `/core`, use **Initialize ZAI CORE**. Do not call the deprecated provisioning wrapper or create any credential.
2. Expected result: one config row, `zai_core_status() = true` for the admin, and one new `core.initialize` audit entry; tenants, clients, keys, and requests remain zero.
3. Verify with aggregate read-only queries and the admin screen. Do not select or display `gate_hash`.
4. Stop if the gate is missing/invalid, the function returns `Configuration mismatch`, the config count is not one, or any tenant/client/key appears. A same-gate repeat is not needed; if a response is lost, inspect state before retrying.

### Stage 2 — prepare the first credential

1. Only after initialization and explicit owner approval, generate the high-entropy credential outside chat and save it as `ZAI_CORE_SERVICE_KEY` using the secure Secrets form. Keep the consumer disconnected.
2. Refresh `/core` and confirm only the provisioning-present boolean. Do not reveal the credential or its hash.
3. Stop if the credential is absent or fails the established format check. Do not work around this by logging, hashing in chat, or adding a browser variable.

### Stage 3 — provision the first tenant/client/key

1. In `/core`, submit the approved tenant slug, app slug, explicit expiry, least-privilege scopes, the default model, and approved RPM/daily quota using **Provision from saved credential**.
2. Expected result: exactly one tenant, one client associated with it, and one unexpired, unrevoked key associated with that client; a `client.provision` audit row; no raw credential or secret hash in the UI.
3. Verify metadata only: tenant/client enabled state, scopes, model, limits, key ID, expiry, and association. Confirm the request count remains zero until inference is intentionally tested.
4. Stop on `Invalid client`, `Key ID unavailable`, permission errors, or any unexpected existing association. The RPC should roll back partial work; inspect before retrying. Retrying the exact same committed inputs can add another audit row, so do not blind-retry.

### Stage 4 — later rotation/revocation, not part of first provisioning

After a consumer has been separately approved and tested, save `ZAI_CORE_ROTATION_KEY`, rotate with a new expiry, move the consumer to the new credential, verify it, then revoke the old key. Verify the old credential fails and the new one succeeds. Disable the client or tenant for immediate non-destructive shutdown. Never delete history to “roll back.”

## Post-initialization authenticated test plan (future; not executed now)

1. **Readiness and models:** use the provisioned credential for `GET /ready` and `GET /models`; expect 200, `database: "ok"`, `provider_configured: true`, and only the allowlisted model. Expect 401 for an invalid credential and 403 for an Origin-bearing request. Record that these calls update `last_used_at`.
2. **Controlled JSON inference:** only with explicit approval, send one minimal `POST /inference` using the default model, a short user message, `stream: false`, and a small token limit. Expect 200, a request ID, and non-empty provider text. Verify one request row reaches `succeeded` with HTTP 200, latency, and character counts; confirm prompt/completion text is absent.
3. **Controlled SSE inference:** separately approve one `stream: true` request. Expect `response.created`, real `response.output_text.delta` events, and `response.completed`; verify terminal accounting and output character count. Do not treat mocked SSE tests as live provider proof.
4. **Validation and denial:** use malformed input, an over-limit payload, and a non-allowlisted model; expect safe 400/403 errors and no provider call. Rate/quota tests consume real allowance and should use a separately approved test client or explicitly approved limits, not silently exhaust the first client.
5. **Accounting and audit:** compare request counts, status/error/http/latency fields, and rate-limit counters before/after the controlled calls. Expect provisioning/rotation/revocation in `zai_core_audit`; inference itself is represented in request accounting, not lifecycle audit.
6. **Tenant isolation:** verify the request’s tenant/client/key are derived from the authenticated credential and that no request field accepts a caller-selected tenant. A true cross-tenant negative test requires a second, separately authorized test tenant/client; do not create one in Stage 1. Existing mocked tests do not prove live RLS isolation.

## Failure, rollback, and recovery rules

- Initialization and provisioning are atomic within their respective RPCs. A failed function must not be “repaired” with manual SQL; inspect state first and use the supported migration workflow only if a new function is genuinely required.
- A lost response after a possible commit requires metadata inspection before retry. Never generate a replacement key merely because the first response was ambiguous.
- There is no current self-service gate-hash rotation: a different gate fails initialization. Confirm the gate is stable before Stage 1; gate recovery requires a separately reviewed schema/function change.
- A worker crash can leave a `zai_core_requests` row `running`; there is no automatic reconciler, and `zai_core_finish` does not report whether it updated a row. Stop and investigate unexpected running rows rather than inventing terminal statuses. Reconciliation is a future hardening task.
- If a provisioned credential is exposed, revoke the key immediately and disable the client if necessary; preserve audit/history and rotate only through the approved secret workflow.

## Verification boundary

Verified now: source/migration structure, live empty initialization state, RLS/function metadata, route entry points, admin/provisioning code paths, and mocked contract-test coverage. Not verified and not attempted: initialization, credential generation/provisioning, authenticated readiness/models, live inference/SSE, quota consumption, live tenant isolation, rotation/revocation, or any external consumer. Execution must wait for review and explicit authorization of each state-changing stage.
