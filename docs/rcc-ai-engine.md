# RCC AI provider engine

RCC AI accepts an ordered list of OpenAI Chat Completions-compatible providers. Provider credentials stay in Cloudflare Pages Functions and are never sent to the browser.

## Cloudflare Pages environment

Set these variables in the production environment:

- `RCC_AI_PROVIDER_ORDER`: comma-separated provider IDs, in priority order. Up to three configured providers are attempted.
- `RCC_AI_PROVIDER_<ID>_URL`: provider base URL or Chat Completions URL.
- `RCC_AI_PROVIDER_<ID>_TOKEN`: provider API token. Store this as a Cloudflare secret.
- `RCC_AI_PROVIDER_<ID>_MODEL`: model name expected by that provider.
- `RCC_AI_PROVIDER_TIMEOUT_MS`: optional timeout per provider, clamped to 5–30 seconds; default 15 seconds.

Provider IDs may contain letters, digits, underscores, and hyphens. They are converted to uppercase environment suffixes, with hyphens converted to underscores.

Example using two providers:

```text
RCC_AI_PROVIDER_ORDER=gemini,groq
RCC_AI_PROVIDER_GEMINI_URL=https://generativelanguage.googleapis.com/v1beta/openai
RCC_AI_PROVIDER_GEMINI_TOKEN=<secret>
RCC_AI_PROVIDER_GEMINI_MODEL=<model-supported-by-your-project>
RCC_AI_PROVIDER_GROQ_URL=https://api.groq.com/openai/v1
RCC_AI_PROVIDER_GROQ_TOKEN=<secret>
RCC_AI_PROVIDER_GROQ_MODEL=<model-supported-by-your-account>
RCC_AI_PROVIDER_TIMEOUT_MS=15000
```

Use the exact model IDs and credentials issued by each provider. The example values are configuration placeholders, not active RCC credentials.

## Routing behavior

1. Providers are attempted in the order specified.
2. Missing, incomplete, or unsafe provider configurations are skipped.
3. Network errors, timeouts, provider errors, oversized responses, malformed JSON, and invalid assistant responses trigger fallback to the next provider.
4. HTTP 400, 413, and 422 stop the chain because the same request is expected to fail at every provider.
5. The router sends the same conversation, tool definitions, and generation settings to each provider, changing only the model and endpoint credentials.
6. A request still passes through RCC's existing authentication and shared user/global daily quota checks before any provider is called.

## Backward compatibility

When `RCC_AI_PROVIDER_ORDER` is unset, the existing `RCC_AI_GATEWAY_URL`, `RCC_AI_GATEWAY_TOKEN`, and `RCC_AI_MODEL` configuration is used as a single-provider route. Existing deployments do not need to migrate immediately.

Do not place provider tokens in frontend files, public variables, the catalog, or chat history.
