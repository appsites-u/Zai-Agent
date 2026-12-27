# ZAI CORE implementation plan

## Verified current state

This planning pass inspected the repository, current secret names, and live database metadata. No files, secrets, data, settings, or deployments were changed, and no tests were run.

- **Runtime:** React 19, TanStack Start, Vite, and a Cloudflare Workers server entry (`src/server.ts`). Lovable Cloud provides Postgres and Supabase Auth. `src/start.ts` installs error/CSRF request middleware and browser-to-server-function auth attachment.
- **Application:** The generated route tree contains the landing/auth routes and authenticated dashboard, departments, agents, projects, tasks/runs, conversations, integrations, approvals, audit, settings, and setup screens. The existing theme provider and shell are shared across those screens.
- **Authorization:** `_authenticated/route.tsx` redirects signed-out users, while server functions independently use `requireSupabaseAuth` and role checks. Live metadata confirms all 14 public tables have RLS enabled. The initial schema is in `drizzle/migrations/0000_migration.sql`; `drizzle/schema.ts` is intentionally blank. The README's reference to `supabase/migrations` does not match the repository layout.
- **AI routing:** `src/lib/ai/cloudflare.ts` calls Cloudflare Workers AI directly. Chat and task runs use each agent's `model_id`; the Setup connection test uses `app_settings.default_model`. `app_settings.ai_timeout_ms` controls completion timeouts. The model pattern and suggested-model list are not an external API allowlist.
- **Chat and streaming:** Chat and task execution call `provider.complete()` and persist the final result or a flagged error. The provider has `stream()` and an SSE parser, but no route or UI calls them; token-by-token chat is not implemented.
- **Usage and errors:** `ai_usage` records user, source, model, status, error code, and latency. Provider errors have stable internal categories. There are no external request IDs, tenant/client attribution, token/cost fields, or API-specific audit records.
- **Secrets:** The secret listing shows `CLOUDFARE_ACCOUNT_ID` and `CLOUDFARE_ACCOUNT_API`; the provider also accepts the canonical `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` names. No values were read. The generated admin client expects `SUPABASE_SERVICE_ROLE_KEY`, but that key is not available for this Lovable Cloud project and will not be a ZAI CORE dependency.
- **Missing infrastructure:** No external API routes, service credentials, scopes, tenant registry, rate limiter, CORS policy, health/readiness endpoints, API tests, or CI workflow were found. Existing tests cover roles, task decisions, provider errors/timeouts, secret aliases, and root-route matching only.

## Gaps to close

1. Current server functions require an end-user Supabase JWT and are RPC endpoints, not a stable external JSON/SSE contract.
2. There is no service-to-service authentication, hashed key storage, rotation, revocation, app identity, scopes, or tenant attribution.
3. Internal agents, tasks, conversations, approvals, and user data must not become externally callable by default.
4. External model access needs an explicit allowlist and request limits; agent configuration alone is not sufficient.
5. Streaming needs a raw HTTP response, upstream cancellation, stream error handling, and usage finalization.
6. External usage needs separate records without prompts, responses, user emails, or privileged internal metadata.
7. Lovable has no built-in distributed rate-limiting primitive. This plan uses atomic database-backed fixed-window counters, accepting window-boundary bursts and additional database writes; strict sliding-window semantics would require an external limiter.

## Implementation

### 1. Add isolated ZAI CORE persistence

Create one additive migration through Lovable's supported migration workflow. Do not alter existing tables, policies, users, roles, or generated migration files.

- `zai_core_tenants`: tenant slug/name and status.
- `zai_core_clients`: tenant, application slug, status, scopes, allowed models, per-minute limit, and daily quota.
- `zai_core_client_keys`: client, public key ID, secret hash, creation/expiration/revocation timestamps, and last-used timestamp. Never store the raw key.
- `zai_core_requests`: request ID, tenant/client/key attribution, model, stream flag, status, safe error code, HTTP status, latency, input/output character counts, and timestamps. Do not store prompts or completions by default.
- `zai_core_rate_limits`: client, window type/start, and atomic request count.

Enable RLS on every table. Grant no anonymous table access. Admin-only authenticated read policies may expose client metadata and request usage, but not key hashes or rate-limit internals. Use narrow `SECURITY DEFINER` functions with fixed `search_path` for credential validation, atomic limit/quota checks, request start/finish logging, provisioning, rotation, and revocation. Revoke broad function execution and grant only the required RPCs to `anon` or `authenticated`; do not use `supabaseAdmin` or broaden existing RLS.

### 2. Add server-only core modules and versioned routes

Keep route handlers thin and place logic in `src/lib/zai-core/` server modules. Add:

- `GET /api/public/v1/health` — dependency-free liveness; no private information.
- `GET /api/public/v1/ready` — service-authenticated readiness for database access and provider configuration; no inference call.
- `GET /api/public/v1/models` — service-authenticated list of models available to that client.
- `POST /api/public/v1/inference` — inference only; JSON by default and SSE when `stream` is true.

Do not add external agent, task, conversation, approval, user, or internal-agent-instruction endpoints. Do not reuse the internal `sendChatMessage` or `runTask` functions for external callers.

### 3. Define authentication, validation, and error contracts

- Accept `Authorization: Bearer <service-key>` only from server-to-server callers. Keys contain a public key ID plus a high-entropy secret; only the secret hash is persisted.
- Derive tenant, application, scopes, models, and quotas from the validated client record, never from request body fields.
- Require `inference:write` for inference and `inference:read` for model listing. Revoked, expired, or disabled credentials fail closed.
- Use strict Zod validation: bounded message count and total content length, allowed roles, model ID, temperature, max tokens, and stream flag. Reject unknown fields and fields such as `agent_id`, `task_id`, `conversation_id`, or `user_id`.
- Intersect the requested model with the global and per-client allowlists. Do not accept arbitrary Cloudflare model IDs.
- Return `X-Request-Id` and a server-generated `request_id` in JSON and stream events. Never log credentials, authorization headers, prompts, or provider response headers.
- Standard error body: `{ request_id, error: { code, message, retryable } }`. Use 400 for invalid input, 401 for authentication failure, 403 for scope/model denial, 429 for limits, 503 for not configured, 504 for timeout, and 502 for provider failure. Return safe messages only; use `Retry-After` on 429.
- Set `Cache-Control: no-store`. Add no `Access-Control-Allow-Origin` or other browser CORS support; the API is server-to-server only.

### 4. Implement real streaming and lifecycle handling

For `stream: true`, call the existing provider's real `stream()` path and return `text/event-stream`; never simulate deltas by splitting a completed response.

Use events `response.created`, `response.output_text.delta`, `response.completed`, and `response.failed`, each carrying the request ID. Before headers are sent, provider failures use the JSON error contract; after streaming starts, emit `response.failed` and close. Abort upstream work on client disconnect, enforce a total/idle stream deadline, and finalize the request log as succeeded, failed, timed out, or aborted.

For non-streaming requests, return `{ request_id, model, output_text }` and optional usage only when the provider actually supplies it. Preserve existing internal chat/task completion behavior.

### 5. Provision credentials without browser exposure

Do not add a raw-key form or display raw keys in React. For the initial Zynta client, use an owner-generated shared secret saved as `ZAI_CORE_ZYNTA_API_KEY` in both projects' server-only Secrets. An admin-triggered server function will read it server-side and store only its hash through the provisioning RPC; the UI receives only client/key metadata.

Rotation creates a second active key hash for a controlled overlap, then revokes the old key after the consumer switches. Revocation and client disablement must take effect without a deployment. Future applications follow the same server-only provisioning pattern.

### 6. Add admin visibility, documentation, and CI

- Add an admin-only ZAI CORE section for client status, scopes/models, usage, rotation, and revocation; never show hashes or secrets.
- Update README and roadmap with the verified architecture, API contract, `drizzle/migrations` workflow, secret names only, and explicit production-readiness criteria.
- Add a CI workflow for the existing lint, test, and production-build scripts, plus the project's supported typecheck path. Do not add a separate deployment workflow.

## Test strategy

### Automated tests

- Credential parsing, hashing, expiry, revocation, rotation overlap, scope checks, and tenant/client attribution.
- Strict request validation, unknown-field rejection, model allowlists, message/token limits, and safe error mapping.
- Missing/invalid/revoked credentials, insufficient scope, disallowed model, rate limit, daily quota, and request-ID propagation.
- Mocked non-streaming and streaming inference, including SSE event order, provider 401/429/500, timeout, abort, empty response, and usage finalization.
- Database RPC tests against a test/local database where available: atomic limits, RLS denial, no anonymous table reads, and no prompt/response persistence.
- Regression tests for existing role decisions, task approval/retry, provider errors, all route matches, and unchanged internal chat/task server functions.

### Live checks after implementation

- Run lint, all unit/integration tests, supported typecheck, and production build.
- With the existing Cloudflare secrets and an admin session, rerun the real Setup connection test; report only pass/fail and safe categories.
- Exercise signed-in UI chat, task run/retry, approvals, persistence, navigation, and theme persistence in the preview.
- After publishing, test health/readiness, auth failures, invalid input, limits, JSON inference, real SSE streaming, timeout/provider errors, and usage attribution through the external API.

Real provider smoke tests require the configured Cloudflare secrets. External end-to-end tests require a published deployment and the Zynta service credential. None of these live tests was run in this planning pass.

## Deployment and rollback

1. Apply the additive migration and implement the API without connecting Zynta.
2. Run all available automated and signed-in regression checks; fix failures before publishing.
3. Publish through Lovable only after implementation and checks are complete. Verify the published routes, then provision the Zynta credential as a separate later step.
4. Roll back application defects by publishing the previous Lovable revision. Immediately disable the client or revoke its keys to stop external access without waiting for a deployment.
5. Keep the additive tables during application rollback. Any later schema removal requires a separate reviewed migration and confirmation that no consumer depends on it.

No user action is required now. Before Zynta is connected, the owner must publish the completed revision and create/store the shared `ZAI_CORE_ZYNTA_API_KEY` in both projects' server-only Secrets; never paste it into chat. Existing Cloudflare secret names require no change.
