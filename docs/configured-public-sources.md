# RCC configured public Lua/Luau source discovery and import

RCC can discover candidate script URLs from owner-configured public indexes, repository listings, feeds, and remote URL lists. The discovery layer reads only the configured index endpoints; it does not crawl arbitrary sites, run browser automation, or execute downloaded code.

## Configure repository variables

Open **Settings → Secrets and variables → Actions → Variables**.

### Candidate code hosts

Set:

- `RCC_PUBLIC_SOURCE_ALLOWED_HOSTS`: exact HTTPS hostnames that are allowed to serve Lua/Luau source files. Separate hosts with commas or new lines. Do not use wildcards.
- `RCC_PUBLIC_SOURCE_URLS`: optional direct raw-code URLs, one per line. This preserves support for manually curated entries.

### Discovery indexes and feeds

Set:

- `RCC_PUBLIC_SOURCE_INDEX_URLS`: public index/feed URLs, one per line. Supported formats are JSON repository listings, plain-text/CSV URL lists, and RSS/Atom/XML feeds. Each feed should expose direct URLs to individual `.lua`, `.luau`, or `.txt` files.
- `RCC_PUBLIC_SOURCE_INDEX_ALLOWED_HOSTS`: separate exact HTTPS hostnames allowed to serve those index documents. Every configured index URL and redirect target must match this list.

For a public GitHub repository, a **Contents API directory endpoint** is a useful index. The JSON response contains `download_url` fields that RCC can discover:

```text
RCC_PUBLIC_SOURCE_INDEX_URLS
https://api.github.com/repos/OWNER/REPOSITORY/contents/path/to/scripts?ref=main

RCC_PUBLIC_SOURCE_INDEX_ALLOWED_HOSTS
api.github.com

RCC_PUBLIC_SOURCE_ALLOWED_HOSTS
raw.githubusercontent.com
```

Replace the owner, repository, branch, and path with a public directory you have reviewed. The API listing can include non-script files too; RCC only sends candidate URLs with supported source-file extensions through the content validator. A separate aggregator feed can list direct raw URLs from multiple public repositories and hosts.

The importer reads each configured index once per run. It does not recursively traverse subdirectories or follow web-page links. Add additional directory endpoints or maintain a public aggregate feed when a repository has multiple folders.

## Stage-one limits

The manual workflow **RCC Configured Public Source Import** uses conservative defaults:

| Control | Default | Hard maximum |
| --- | ---: | ---: |
| Index/feed URLs inspected | 5 | 20 |
| Discovered/direct code URLs validated | 20 | 100 |
| New catalog records per run | 100 | 500 |
| Index response size | 150 KB | 150 KB |
| Code response size | 150 KB | 150 KB |
| Redirects per index or code URL | 3 | 3 |
| Pause between requests | 1,200 ms | 10,000 ms |
| Transient-error retries | 3 | 3 |

The existing direct URL list remains optional. The workflow combines it with candidate links found in configured indexes, removes duplicate URLs, and then applies the code URL limit.

## Run and review

1. Run the workflow with **Apply = false**. This remains the default and does not write catalog files.
2. Review the summary:
   - `indexesConfigured`, `indexesInspected`, and `indexesFetched`;
   - `feedDiscoveredUrls`, `discoveredUrls`, and `uniqueDiscoveredUrls`;
   - `validatedUrls`, which counts code URLs that passed the content checks;
   - `rejectedByDomain` and `rejectedByFormat`, plus detailed reason counters;
   - `indexRejectedByDomain` and `indexRejectedByFormat`, for invalid or untrusted index endpoints.
3. Remove dead, noisy, or low-quality index sources and hosts that repeatedly trigger rate limits.
4. Run again with **Apply = true** only after reviewing the dry-run output.
5. Start with a few index endpoints and 20 candidates. Increase limits only after acceptance rate and rate-limit behavior are understood.

## Validation and safety

- HTTPS only. No credentials, fragments, nonstandard ports, IP literals, localhost, or unlisted hosts.
- Index endpoints and code URLs use separate exact-host allowlists. Every redirect is manual, limited to three hops, and revalidated against the matching allowlist.
- Index documents are limited to 150 KB. Index formats are JSON, plain text, CSV, RSS, Atom, and XML; HTML/XHTML and empty or malformed JSON documents are rejected.
- Candidate URLs must be HTTPS and use a `.lua`, `.luau`, or `.txt` path extension before a code download is attempted.
- Each code response is streamed and capped at 150 KB. HTML, XHTML, JSON, empty responses, common error pages, invalid UTF-8, unsupported content types, and non-Lua/Luau-looking content are rejected.
- HTTP 408/425/429/5xx responses receive bounded retries with `Retry-After` and exponential backoff; requests are paced.
- SHA-256, ID, and source URL deduplication runs against the existing catalog and the current batch.
- Existing content-deny filters remain active. Executor APIs continue to receive the shared entry builder's review flags.
- Code is downloaded and stored as text only. No `eval`, `loadstring`, process execution, Roblox runtime, or other code execution is used.
- Lua/Luau checks use content heuristics; they are not a full language parser or a guarantee that code is safe to execute.
- The workflow uses the static catalog store only. It does not connect to or write to Netlify Database. With Apply enabled, the existing catalog writer updates the static manifest/partitions and generated catalog-ID index.
