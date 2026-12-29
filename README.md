# Zai Agent

Zai Agent is App Sites' **internal-use-only** AI agent command center. It is not a public consumer chatbot. The same application also hosts **ZAI CORE**, an isolated, tenant-scoped inference API for explicitly approved App Sites services.

## Architecture

- **Application:** React 19, TypeScript, TanStack Start, Vite and Cloudflare Workers runtime.
- **Data and auth:** Lovable Cloud Postgres and managed authentication. `admin`, `operator` and `viewer` roles live in `user_roles`; server functions re-check authorization and database row-level security remains enabled.
- **Workspace:** departments, agents, projects, tasks/runs, conversations, integrations, approvals, audit, settings and setup use real persistence and server-side role checks.
- **AI provider:** Cloudflare Workers AI through `src/lib/ai/cloudflare.ts`. Provider credentials are read only inside server handlers. Empty replies, provider failures and timeouts are errors, never fabricated assistant messages.
- **ZAI CORE:** thin versioned routes in `src/routes/api/public/v1/` and isolated logic in `src/lib/zai-core/`. It exposes model inference only; it does not expose workspace agents, tasks, conversations, approvals or user data.

## ZAI CORE API

| Endpoint | Access | Behavior |
| --- | --- | --- |
| `GET /api/public/v1/health` | Public | Dependency-free liveness and a request ID. |
| `GET /api/public/v1/ready` | Service credential + `inference:read` | Authenticated database/provider-configuration readiness. |
| `GET /api/public/v1/models` | Service credential + `inference:read` | Intersection of global and client model allowlists. |
| `POST /api/public/v1/inference` | Service credential + `inference:write` | Strict JSON inference; `stream: true` uses real provider SSE. |

Requests use `Authorization: Bearer <service-credential>` and no browser CORS is enabled. Requests carrying an `Origin` header are rejected. Responses are `Cache-Control: no-store`, include `X-Request-Id`, and use a safe `{ request_id, error: { code, message, retryable } }` error contract. Payload size, message count/content, roles, model, temperature and token limits are bounded.

Service credentials have a public key ID and a high-entropy secret. Only a SHA-256 hash is stored in the isolated key table; raw credentials are never returned by an admin function or rendered in React. Keys can expire, rotate with overlap and be revoked. Clients and tenants can be disabled without deployment. Per-minute and daily limits use atomic database fixed-window counters; a window-boundary burst is possible, so strict sliding-window semantics would require an external limiter.

Request accounting stores attribution, model, stream flag, status, safe error code, HTTP status, latency and character counts. Prompts and completions are not stored in `zai_core_requests`.

## Server environment variables

Add secrets only in **Lovable → Project Settings → Secrets**. Never paste them into chat, source code or browser environment variables.

| Name | Purpose |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Canonical Cloudflare Workers AI configuration. |
| `CLOUDFARE_ACCOUNT_ID`, `CLOUDFARE_ACCOUNT_API` | Existing saved aliases accepted for this project; no rename is required. |
| `ZAI_CORE_RPC_SECRET` | Server-only internal gate for the isolated database RPCs. |
| `ZAI_CORE_SERVICE_KEY` | Optional provisioning credential for a new client; add only when provisioning is intended. |
| `ZAI_CORE_ROTATION_KEY` | Optional rotation credential; add only when rotating a client key. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Managed Lovable Cloud runtime configuration. |

The app does not require a service-role key. The Cloudflare test and ZAI CORE readiness report distinguish configured credentials from a successful inference.

## Admin setup

1. Sign in as an existing admin and open **ZAI CORE** in the workspace navigation.
2. Confirm `ZAI_CORE_RPC_SECRET` is present, then initialize the isolated core. This records only a gate hash; it does not create a service key or connect Zynta.
3. Only when an external app is approved, add `ZAI_CORE_SERVICE_KEY` through the secure Secrets form and provision its tenant/client, scopes, model and quotas from the admin screen. The raw value is never shown.
4. For rotation, add `ZAI_CORE_ROTATION_KEY` through Secrets, rotate, move the consumer to the new credential, then revoke the old key. Disable a client or revoke keys to stop access.
5. Use **Setup → Test connection** for a real Cloudflare completion. A successful test is required before calling the provider connected.

ZAI CORE currently has no provisioned clients or service keys. Zynta is intentionally not connected.

## Local development and checks

```sh
bun install
bun run dev                 # http://localhost:8080
bun run test                # Vitest unit/integration/regression tests
bun run lint                # ESLint; existing fast-refresh warnings are non-fatal
oj typecheck -b --noEmit    # supported strict typecheck in the Lovable sandbox
bun run build               # production client, SSR and Worker build
```

The test suite covers role/task decisions, provider error mapping, credential validation, model allowlists, bounded JSON, authentication failures, quotas, request IDs, accounting, JSON/SSE behavior, timeouts, aborts, streaming failures and route matching. Handler tests use mocked persistence/provider boundaries and do not use production credentials. A signed-in browser pass on Dec 29 2026 verified project creation, a real task run, persisted chat with an assistant reply, theme persistence, mobile navigation and the Setup provider test. Published end-to-end behavior still requires the published environment.

CI is defined in `.github/workflows/ci.yml` and runs install, lint, strict typecheck, tests and the production build.

## Migrations

Schema changes go through Lovable's supported migration workflow. The repository's actual migration files are in `drizzle/migrations/`; `drizzle/schema.ts` is intentionally blank and generated migration metadata must not be hand-edited. Existing workspace tables and RLS are preserved; ZAI CORE uses additive isolated tables and narrowly scoped RPCs.

## Deployment

Publishing is a separate, explicit owner action. This milestone does not publish or deploy anything.

- **Lovable / Cloudflare Workers:** publish the verified revision through Lovable, then test the published health, readiness, authentication, JSON and SSE routes. Add the deployed URL to the authentication redirect URLs.
- **Vercel alternative:** import the repository, use the Other framework preset and `bun run build`; configure the TanStack Start/Nitro Vercel target and all required server environment variables. This path has not been deployed or verified here.
- **Cloudflare Worker alternative:** deploy the generated Worker with the appropriate Cloudflare tooling and configure the same secrets as Cloudflare secrets. This path has not been deployed or verified here.

## Readiness status

The implementation is not being called production-ready in this milestone. Remaining gates are an explicit publish, published API verification, and—only when approved—service-key provisioning and external consumer testing. Chat in the workspace still waits for a complete provider reply; token-by-token chat UI streaming is a separate pending enhancement.
