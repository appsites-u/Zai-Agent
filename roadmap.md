# Zai Agent roadmap

## ZAI CORE milestone
- [ ] Isolated credential, attribution, quota and request-log schema
- [ ] Versioned inference-only JSON/SSE API with safe authentication and errors
- [ ] Admin client controls without exposing credentials
- [ ] Automated API/streaming/security tests and existing UI regression checks
- [ ] Documentation, CI, lint, typecheck and production build
- [ ] Published endpoint verification (waits on owner publishing; do not publish automatically)
- [ ] Zynta connection (explicitly deferred; requires shared server-only credential)

## Existing product
- [x] Add Sign in with Lovable while retaining email/password sign-in
- [x] Check Cloudflare secret presence (both missing) and refresh Setup checklist/roadmap
- [x] Database schema, roles, row-level security (on for all 14 tables), approvals, audit triggers
- [x] Sign-in, protected app shell, persistent theme toggle, all workspace screens
- [x] Server-side task run/retry, chat persistence, connection test
- [x] Tests (roles, task decisions, AI errors/timeouts), README
- [ ] Token-by-token streaming in chat UI (provider supports streaming; chat UI still waits for full reply)
- [x] Both existing accounts are admins (verified: 2 users, 2 admins)
- [ ] Signed-in end-to-end check of tasks/chat (blocked: Cloudflare secrets)
- [x] Cloudflare connection test passed via Setup (Dec 1 2026)
- [x] Cloudflare secrets saved (as CLOUDFARE_ACCOUNT_ID / CLOUDFARE_ACCOUNT_API; app accepts both spellings)
