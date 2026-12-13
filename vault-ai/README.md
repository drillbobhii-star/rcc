# RCC Vault AI — Phase A

Separate Node.js service; do not add this process to the Discord bot.

## Runtime
- Node.js 20+
- Start: `node src/server.js`
- Health: `GET /health`
- Search: `POST /api/vault/jobs`
- Jobs: `GET /api/vault/jobs` and `GET /api/vault/jobs/:uuid`
- Candidates: `GET /api/vault/candidates?status=needs_review`

## Railway variables
- `PORT`
- `RCC_VAULT_WORKER_TOKEN` — long random secret shared only with Cloudflare Pages
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `TAVILY_API_KEY`
- `SERPER_API_KEY`
- `DEEPSEEK_API_KEY`
- Optional: `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL`

## Cloudflare Pages variables
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `RCC_VAULT_WORKER_URL`
- `RCC_VAULT_WORKER_TOKEN`

Never put service-role or provider keys in browser code. Cloudflare routes validate the Supabase session and RCC admin email before proxying.

## Phase A boundary
This service only searches, summarizes and stores metadata. It does not fetch source files, execute code, write to the private GitHub Vault, or publish to the public catalog. License status stays unknown until Phase B verifies evidence.

Apply `supabase/sql/rcc_vault_phase_a.sql` to the active RCC Supabase project before enabling Railway.