# ZAI CORE implementation plan

## Verified current state

Inspected the repository, secret names, and live database metadata. No project files, secrets, data, settings, or deployments were changed; no tests were run in this planning pass.

- **Runtime:** React 19, TanStack Start, Vite, and a Cloudflare Workers entry (`src/server.ts`). Lovable Cloud provides Postgres and Supabase Auth. `src/start.ts` installs error/CSRF middleware and browser-to-server-function auth attachment.
- **Product:** The route tree contains auth plus authenticated dashboard, departments, agents, projects, tasks/runs, conversations, integrations, approvals, audit, settings, and setup. The existing shell and persistent theme are shared.
- **Authorization:** `_authenticated/route.tsx` redirects signed-out users; server functions independently use `requireSupabaseAuth` and role checks. Live metadata confirms RLS on all 14 public tables. The initial schema is `drizzle/migrations/0000_migration.sql`; `drizzle/schema.ts` is intentionally blank. README's `supabase/migrations` reference does not match the repository.
- **AI routing:** `src/lib/ai/cloudflare.ts` calls Cloudflare Workers AI. Chat/tasks use each agent's `model_id`; Setup uses `app_settings.default_model`; `ai_timeout_ms` controls completion timeouts. The model pattern and suggested list are not an external allowlist.
- **Chat/streaming:** Chat and tasks call `provider.complete()` and persist the final reply or a flagged error. The provider has `stream()` and an SSE parser, but no route or UI uses them; UI token streaming is not implemented.
- **Usage:** `ai_usage` stores user, source, model, status, error code, and latency. There are no external request IDs, tenant/client attribution, token/cost fields, or API audit records.
- **Secrets:** Only names were inspected. `CLOUDFARE_ACCOUNT_ID` and `CLOUDFARE_ACCOUNT_API` exist; canonical `CLOUDFLARE_ACCOUNT_ID`/`CLOUDFLARE_API_TOKEN` aliases are also supported. `SUPABASE_SERVICE_ROLE_KEY` is unavailable for this Lovable Cloud project and will not be a dependency.
- **Missing:** No external API routes, service credentials, scopes, tenant registry, rate limiter, CORS policy, health/readiness endpoints, API tests, or CI workflow. Existing tests cover roles, task decisions, provider errors/timeouts, secret aliases, and root-route matching.

## Gaps to close

1. Current server functions require an end-user JWT and are RPC endpoints, not a stable external JSON/SSE contract.
2. No service authentication, hashed keys, rotation, revocation, app identity, scopes, or tenant attribution exists.
3. Internal agents, tasks, conversations, approvals, and user data must remain inaccessible to API clients by default.
4. External inference needs model allowlists, quotas, rate limits, streaming cancellation, and safe errors.
5. External usage must be separate and must not store prompts, responses, user emails, or privileged metadata.
6. Lovable has no built-in distributed rate limiter. This plan uses atomic database fixed-window counters, accepting window-boundary bursts and extra database writes; strict sliding-window semantics would require an external limiter.

## Implementation

### 1. Add isolated persistence

Create one additive migration through Lovable's supported workflow. Do not alter existing tables, policies, users, roles, or generated migrations.

- `zai_core_tenants`: tenant slug/name and status.
- `zai_core_clients`: tenant, app slug, status, scopes, allowed models, per-minute limit, and daily quota.
- `zai_core_client_keys`: client, public key ID, secret hash, expiry/revocation timestamps, and last-used timestamp; never the raw key.
- `zai_core_requests`: request ID, tenant/client/key, model, stream flag, status, safe error code, HTTP status, latency, input/output character counts, and timestamps; no prompts/completions by default.
- `zai_core_rate_limits`: client, window type/start, and atomic count.

Enable RLS everywhere and grant no anonymous table access. Admin-only authenticated read policies may expose client metadata and usage, not key hashes or limiter internals. Use narrow `SECURITY DEFINER` RPCs with fixed `search_path` for key validation, atomic limits, request start/finish logging, provisioning, rotation, and revocation. Grant execution only as required; do not use `supabaseAdmin` or broaden existing RLS.

### 2. Add versioned inference-only routes

Keep handlers thin and logic in `src/lib/zai-core/` server modules:

- `GET /api/public/v1/health`: dependency-free liveness, no private information.
- `GET /api/public/v1/ready`: service-authenticated database/provider-configuration readiness; no inference.
- `GET /api/public/v1/models`: models available to the authenticated client.
- `POST /api/public/v1/inference`: JSON by default, SSE when `stream` is true.

Do not expose agents, tasks, conversations, approvals, users, or internal instructions. Do not reuse `sendChatMessage` or `runTask` for external callers.

### 3. Define the security and error contract

- Accept `Authorization: Bearer <service-key>` only from server-to-server callers. Keys contain a public key ID and high-entropy secret; persist only the hash.
- Derive tenant, app, scopes, models, and quotas from the client record, never request fields.
- Require `inference:write` for inference and `inference:read` for model listing. Revoked, expired, or disabled credentials fail closed.
- Validate strictly with Zod: bounded messages/content, allowed roles, model, temperature, max tokens, and stream flag. Reject unknown fields and `agent_id`, `task_id`, `conversation_id`, or `user_id`.
- Intersect requested models with global and per-client allowlists; never accept arbitrary Cloudflare IDs.
- Return a server-generated `X-Request-Id`/`request_id`. Never log credentials, auth headers, prompts, or provider response headers.
- Error body: `{ request_id, error: { code, message, retryable } }`. Use 400 invalid input, 401 authentication, 403 scope/model denial, 429 limits, 503 not configured, 504 timeout, and 502 provider failure. Return safe messages and `Retry-After` on 429.
- Set `Cache-Control: no-store`. Add no browser CORS headers; the API is server-to-server only.

### 4. Implement real streaming and lifecycle handling

For `stream: true`, call the provider's real `stream()` and return `text/event-stream`; never split a completed response into fake deltas. Emit `response.created`, `response.output_text.delta`, `response.completed`, and `response.failed`, each with the request ID. Before headers, failures use JSON errors; after streaming starts, emit `response.failed` and close.

Abort upstream work on disconnect, enforce total/idle stream deadlines, and finalize usage as succeeded, failed, timed out, or aborted. Non-streaming responses return `{ request_id, model, output_text }` and optional usage only when supplied by the provider. Preserve internal chat/task behavior.

### 5. Provision credentials without browser exposure

Do not add a raw-key form or display raw keys in React. For initial Zynta access, the owner creates a shared secret stored as `ZAI_CORE_ZYNTA_API_KEY` in both projects' server-only Secrets. An admin-triggered server function reads it server-side and stores only its hash through the provisioning RPC; the UI receives only metadata.

Rotation creates a second active hash for a controlled overlap, then revokes the old key after the consumer switches. Revocation/client disablement works without deployment. Future apps use the same server-only pattern.

### 6. Add admin visibility, docs, and CI

- Add an admin-only ZAI CORE section for client status, scopes/models, usage, rotation, and revocation; never show hashes or secrets.
- Update README/roadmap with verified architecture, API contract, `drizzle/migrations`, secret names only, and readiness criteria.
- Add CI for lint, tests, production build, and the supported typecheck path; no deployment workflow.

## Test strategy

### Automated

- Key parsing, hashing, expiry, revocation, rotation overlap, scopes, and tenant/client attribution.
- Strict validation, unknown fields, model allowlists, message/token limits, and safe errors.
- Missing/invalid/revoked credentials, insufficient scope, disallowed model, rate limit, daily quota, and request IDs.
- Mocked JSON/SSE inference: event order, provider 401/429/500, timeout, abort, empty response, and usage finalization.
- Where a test database is available: atomic limits, RLS denial, no anonymous table reads, and no prompt/response persistence.
- Regressions for roles, task approval/retry, provider errors, all routes, and unchanged internal chat/task functions.

### Live checks after implementation

- Run lint, all tests, supported typecheck, and production build.
- With existing Cloudflare secrets and an admin session, rerun the real Setup connection test; report only pass/fail and safe categories.
- Exercise signed-in UI chat, task run/retry, approvals, persistence, navigation, and theme persistence.
- After publishing, test health/readiness, auth failures, invalid input, limits, JSON inference, real SSE, timeout/provider errors, and usage attribution.

Real provider smoke tests need the configured Cloudflare secrets. External end-to-end tests need a published deployment and Zynta credential. None was run during planning.

## Deployment and rollback

1. Apply the additive migration and implement the API without connecting Zynta.
2. Run all automated and signed-in regression checks; fix failures before publishing.
3. Publish through Lovable only after implementation/checks complete. Verify published routes; provision Zynta later.
4. Roll back defects by publishing the previous Lovable revision. Disable the client or revoke keys to stop access immediately.
5. Keep additive tables during application rollback. Schema removal needs a separate reviewed migration after confirming no dependencies.

No user action is required now. Before Zynta connects, the owner must publish the completed revision and create/store `ZAI_CORE_ZYNTA_API_KEY` in both projects' server-only Secrets, never in chat. Existing Cloudflare secret names need no change.
