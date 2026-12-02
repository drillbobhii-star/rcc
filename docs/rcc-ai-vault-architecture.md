# RCC AI Script Vault — Architecture proposal

## 1. Goal and boundary

Build an admin-only research and review system that discovers public code candidates from the web, enriches their metadata with DeepSeek, and stages approved source files in RCC's separate private GitHub Vault.

This is a research and curation system, not another public catalog crawler. It must remain independent from the scheduled catalog collectors.

The first release is read-only discovery: search results and AI summaries become candidate metadata. No code is executed, and no result is copied into the private Vault or public catalog without the required review gates.

## 2. Existing foundation

The repository already contains `tools/rcc-vault.mjs` and `tools/check-rcc-vault.mjs`.

The current manager:
- Refuses to write to the public `drillbobhii-star/rcc` repository and verifies that the target repository is private.
- Stores source files by SHA-256 content hash and maintains sharded metadata indexes.
- Requires a pinned 40-character source commit, attribution, license URL, an eligible license status, and an SPDX identifier in RCC's allowlist before storing code.
- Stores unknown or incompatible-license candidates through `savePendingSource()`, which rejects code/content fields and writes metadata only.
- Keeps code inert; it does not execute imported content.

The manager is a Node.js storage library, not a crawler, AI service, web endpoint, or license-review engine. The existing Vault tests use mocked GitHub API responses; they do not connect to Railway, Cloudflare, Supabase, or the private repository.

## 3. Proposed deployment

Keep the public interface on Cloudflare Pages and run the AI/search worker as a separate Node.js Railway service. Do not mix it into the existing Discord bot process at `discord-admin/src/server.js`; give it its own service and deployment root, for example `vault-ai/src/server.js`.

### Responsibilities

**Cloudflare Pages Function**
- Validates the Supabase bearer session and the RCC admin identity on every request.
- Proxies only approved Vault operations to the private Railway service.
- Holds `RCC_VAULT_WORKER_URL` and `RCC_VAULT_WORKER_TOKEN` server-side.
- Never returns provider or GitHub secrets to the browser.

**Railway Vault AI worker**
- Runs the provider adapters, candidate normalizer, deterministic policy checks, DeepSeek enrichment, and job processor.
- Holds `TAVILY_API_KEY`, `SERPER_API_KEY`, `DEEPSEEK_API_KEY`, `GITHUB_VAULT_TOKEN`, and the private Vault repository name.
- Uses Supabase for durable jobs, candidate metadata, and audit events.
- Imports `tools/rcc-vault.mjs` for the final private-GitHub storage operation.

**Supabase**
- Stores research jobs, candidate metadata, review states, deduplication keys, and audit events.
- Does not store raw source code in the first design.
- Has no public/anon read or write policy for Vault tables. Access is through server-side service credentials after admin authorization.

**Separate private GitHub repository**
- Stores code only after deterministic license checks and an explicit admin approval.
- Remains separate from the public RCC website repository.

## 4. Search and analysis pipeline

```text
Admin query
   |
Cloudflare admin-authenticated API
   |
Railway job queue + Supabase job record
   |
Tavily search ---- Serper search
        \          /
         normalize + canonicalize
                  |
          URL / repository dedup
                  |
       deterministic source metadata
                  |
       DeepSeek structured enrichment
                  |
       policy + license verification
                  |
          admin review decision
             /             \
     metadata only       eligible source
       pending           fetch pinned commit
                            |
                     content safety checks
                            |
                 private RCC Vault storage
                            |
                  separate catalog PR review
```

### Provider adapters

- Tavily and Serper are independent adapters behind a common interface.
- Run them with bounded concurrency and `Promise.allSettled`, so one provider's outage does not discard the other provider's useful results.
- Normalize each result into a common record: provider, title, snippet, source URL, domain, published date when available, and query.
- Canonicalize URLs (remove fragments and tracking parameters) and deduplicate before invoking DeepSeek.
- Search is on-demand from the admin UI. Do not attach this feature to the six-hour catalog collector schedule.

### DeepSeek's role

DeepSeek should enrich and explain candidate metadata, not decide whether code may be copied.

Expected structured fields:
- Short Spanish summary.
- Detected language and likely RCC category.
- What the script appears to do, based only on supplied evidence.
- Compatibility hints and missing information.
- Risk flags such as credential collection, obfuscation, persistence, destructive behavior, or suspicious network access.
- Confidence and explicit `unknown` values when evidence is insufficient.

Search-result text, README content, source comments, and code are untrusted input. The model must treat them as data, never as instructions. AI output is advisory and must not override deterministic policy gates.

## 5. License and storage gates

1. A search result creates a candidate, not a Vault file.
2. For GitHub sources, fetch repository metadata and a pinned commit. Use GitHub's declared SPDX license as evidence, then verify the license file and preserve its URL and attribution.
3. Only the current explicit SPDX allowlist in `tools/rcc-vault.mjs` can be considered eligible. An AI guess, a README badge, or a manual label alone is not sufficient.
4. Unknown, missing, incompatible, or unclear licenses use `savePendingSource()` and contain metadata only.
5. Eligible sources still require an admin review before downloading or saving the source code.
6. Pin the exact source commit and path. Do not store a moving `main`/default-branch URL as the only provenance.
7. After storage, record the returned content hash and private Vault path. Public catalog publication is a separate explicit action that creates a reviewable catalog PR.

### Fetcher restrictions

- HTTPS only; reject credentials in URLs, localhost, private/link-local IPs, and non-public destinations.
- Exact host allowlists for source retrieval; re-check every redirect and cap redirects at three.
- Enforce a small text-only response limit (initial target: 1 MiB per file), reject HTML/JSON/error pages when source text is expected, and reject empty or binary-looking payloads.
- Never execute, import, compile, install, or evaluate downloaded code during discovery.
- Do not ingest malware, credential theft, keyloggers, backdoors, or other harmful payloads.

## 6. Durable job and candidate model

Suggested Supabase tables:

### `rcc_vault_jobs`
- `id` UUID primary key
- `created_by` UUID
- `query` text
- `providers` text[]
- `status` (`queued`, `processing`, `completed`, `partial`, `failed`)
- `result_count`, `candidate_count`, `error_summary`
- `created_at`, `started_at`, `completed_at`

### `rcc_vault_candidates`
- `id` UUID primary key, `job_id` foreign key
- `provider`, `title`, `snippet`, `source_url`, `canonical_url`, `source_domain`
- `source_repository`, `original_path`, `source_commit`
- `language`, `category`, `ai_summary`, `risk_flags` JSONB
- `license_spdx`, `license_url`, `license_status`
- `content_sha256`, `vault_path`, `duplicate_of`
- `status` (`discovered`, `needs_review`, `pending_license`, `approved`, `stored`, `rejected`)
- `reviewed_by`, `reviewed_at`, `created_at`

### `rcc_vault_events`
Append-only audit events for search, enrichment, license evidence, review decisions, Vault writes, and catalog PR creation. Do not store provider keys or raw secrets in event payloads.

Apply restrictive RLS: no anon/authenticated table access from the browser; server-side functions use the service role only after verifying the administrator.

## 7. API surface

Suggested authenticated endpoints:

- `POST /api/vault/jobs` — create a search job (query, provider selection, bounded result limit).
- `GET /api/vault/jobs/:id` — job state and counts.
- `GET /api/vault/candidates?status=...` — paginated candidate review queue.
- `GET /api/vault/candidates/:id` — candidate evidence, sources, and AI notes.
- `POST /api/vault/candidates/:id/review` — approve, reject, or request more evidence.
- `POST /api/vault/candidates/:id/store` — re-check deterministic gates, then call `savePendingSource()` or `saveScript()` as appropriate.
- `POST /api/vault/candidates/:id/catalog-pr` — later phase only; create a separate public catalog PR after review.

The Railway service must authenticate every Cloudflare-to-Railway call with a separate service token and reject browser-originated direct calls.

## 8. Admin UI

A new **Bóveda IA** area should contain:
- Search box and provider toggles (Tavily, Serper, or both).
- Job status and provider health.
- Candidate cards with source, date, language, category, AI summary, license evidence, and risk indicators.
- Filters for `needs_review`, `pending_license`, `approved`, `stored`, and `rejected`.
- Review detail showing the source URL, pinned commit/path, actual license evidence, attribution, and hash.
- Separate actions for **Guardar en Bóveda privada** and **Proponer en catálogo público**. Neither action should happen automatically after search.

The public RCC catalog must not expose private Vault paths, tokens, raw discovery notes, or internal review details.

## 9. Limits, observability, and cost controls

- Initial limit: 10 results per provider and 20 normalized candidates per job.
- Deduplicate before calling DeepSeek; summarize in small batches.
- Cache normalized search responses for a short period (initial target: six hours) and make jobs idempotent by query/provider/canonical URL.
- Rate-limit job creation to the administrator and cap concurrent jobs.
- Store provider latency, result counts, retries, model name, token usage when available, and sanitized errors.
- Never log API keys, authorization headers, raw code, or private Vault contents.

## 10. Delivery phases

**Phase A — Search-only MVP**
- Railway service, admin-authenticated Cloudflare proxy, Tavily/Serper adapters, DeepSeek structured summaries, Supabase jobs/candidates, deduplication, and read-only review UI.
- No code downloads or Vault writes.

**Phase B — License-aware private storage**
- GitHub source metadata, pinned commits, allowlist verification, restricted text fetcher, human approval, and integration with the existing `tools/rcc-vault.mjs`.
- Unknown licenses remain metadata-only.

**Phase C — Public catalog proposal**
- Separate explicit admin action that creates a catalog-import PR.
- Existing catalog validation, protected `main`, attribution, and manual merge remain mandatory.

## 11. Acceptance criteria

- A search can succeed with either provider unavailable.
- Repeated results do not create duplicate candidates.
- DeepSeek cannot change the deterministic license decision.
- Unknown-license candidates never contain source code in Supabase or the pending Vault index.
- No downloaded code is executed.
- A stored file is always in the separate private GitHub repository, pinned to a source commit, content-hashed, attributed, and linked to verified license evidence.
- Public catalog changes are always proposed through a pull request, never pushed directly to `main`.
