# Zai Agent roadmap

## ZAI CORE milestone
- [x] Isolated credential, attribution, quota and request-log schema
- [x] Versioned inference-only JSON/SSE API with safe authentication and errors
- [x] Admin client controls without exposing credentials
- [x] Automated API/streaming/security tests and route regression coverage
- [x] Documentation, CI, lint, typecheck and production build
- [x] Signed-in ZAI CORE admin, dashboard/theme, tasks and conversations browser checks
- [ ] Published endpoint verification (waits on owner publishing; do not publish automatically)
- [ ] External service-key provisioning and consumer end-to-end tests (explicitly deferred)
- [ ] Zynta connection (explicitly deferred; no Zynta credentials or changes)

## Existing product
- [x] Sign in with Lovable while retaining email/password sign-in
- [x] Database schema, roles, row-level security, approvals and audit triggers
- [x] Sign-in, protected app shell, persistent theme toggle and all workspace screens
- [x] Server-side task run/retry, chat persistence and connection test
- [x] Existing accounts and administrator roles preserved; no role changes in this milestone
- [x] Cloudflare connection test passed through Setup on Dec 1 2026
- [x] Cloudflare secrets saved; app accepts canonical and existing CLOUDFARE_* aliases
- [x] Real Cloudflare connection test passed through Setup on Dec 29 2026
- [x] Signed-in end-to-end check of project creation, task run and chat persistence (Dec 29 2026)
- [ ] Token-by-token streaming in chat UI (provider supports streaming; chat UI waits for full replies)
