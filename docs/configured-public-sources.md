# RCC configured public Lua/Luau sources

This stage adds an isolated importer for owner-configured **direct raw-code URLs**. It does not scrape arbitrary websites or discover URLs automatically.

## Configure repository variables

Open **Settings → Secrets and variables → Actions → Variables** and set:

- `RCC_PUBLIC_SOURCE_URLS`: one direct public raw-code URL per line. Comma or semicolon separators are also accepted. Stage one inspects at most 20 URLs per run.
- `RCC_PUBLIC_SOURCE_ALLOWED_HOSTS`: exact HTTPS hostnames for those URLs, separated by commas or new lines. Do not use wildcards. Every initial URL and every redirect target must match an exact host in this list.

Example configuration (replace these placeholders with sources you have reviewed):

```text
RCC_PUBLIC_SOURCE_URLS
https://raw.githubusercontent.com/OWNER/REPOSITORY/BRANCH/path/to/script.lua
https://cdn.example.org/public/scripts/example.luau

RCC_PUBLIC_SOURCE_ALLOWED_HOSTS
raw.githubusercontent.com
cdn.example.org
```

Only endpoints that return the raw source are suitable. A web page, repository HTML page, search result, archive, or generic API listing is not accepted as source content.

## Stage 1 limits

The manual workflow `RCC Configured Public Source Import` starts with conservative defaults:

| Control | Initial value | Hard maximum |
| --- | ---: | ---: |
| URLs inspected per run | 20 | 100 |
| New catalog records per run | 100 | 500 |
| Response size per URL | 150 KB | 150 KB |
| Redirects per URL | 3 | 3 |
| Pause between requests | 1,200 ms | 10,000 ms |
| Transient-error retries | 3 | 3 |

A configured URL represents one direct Lua/Luau file in this first stage. The target is an additional upper bound, not a promise that one URL will produce multiple records.

## Run and promote in stages

1. Run the workflow with **Apply = false**. This is the default and does not write files.
2. Review the per-host summary: inspected, downloaded, added, duplicates, rejected reasons, and retry count.
3. Keep only hosts that consistently return useful source code. Remove HTML pages, dead links, low-quality results, and domains that cause repeated rate limits from the variables.
4. Run again with **Apply = true** only after reviewing the preview.
5. Begin with 20 URLs. Increase to 50–100 only after the first batch has a good Lua/Luau acceptance rate. Do not configure hundreds of URLs until several small batches show acceptable quality and rate-limit behavior.

## Validation and safety

- HTTPS only. No credentials, fragments, nonstandard ports, IP literals, localhost, or unlisted hosts.
- Redirects are manual and each target is revalidated against the exact host allowlist.
- HTML, XHTML, JSON, empty responses, common error pages, invalid UTF-8, unsupported content types, and non-Lua/Luau-looking content are rejected.
- Each response is streamed and capped at 150 KB.
- HTTP 408/425/429/5xx responses receive bounded retries with `Retry-After` and exponential backoff; requests are paced.
- Hash, ID, and source URL deduplication runs against both the existing catalog and the current batch.
- Existing content-deny filters remain active. Executor APIs are recorded as review flags by the shared entry builder.
- Code is downloaded and stored as text only. No `eval`, `loadstring`, process execution, Roblox runtime, or other code execution is used.
- The source is checked using RCC's Lua/Luau content heuristics; this is not a full language parser or a guarantee that the script is safe to run.
- The workflow uses the static catalog store only. It does not connect to or write to Netlify Database. When Apply is true, the catalog manifest/partitions and generated catalog-ID index are updated through the existing catalog writer; no application database tables are changed.
