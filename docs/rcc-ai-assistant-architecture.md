# RCC AI Assistant — deployment and security

## Scope

RCC AI is a single assistant for the public RCC application. The browser widget is shared by the catalog, Roblox games, Roblox Studio, trends and the in-page Obfuscator. It is separate from RCC Mensajes, Rocío Ayuda and the admin-only AI Vault.

The browser tool bridge exposes a fixed allowlist:

- Search published catalog entries and show matching cards.
- Navigate to catalog sections, Studio, trends and recent scripts.
- Apply values that already exist in RCC's filter controls.
- Open a published script ficha by ID.
- Open the local Obfuscator and optionally place text in its editor.
- Open or close the existing filter drawer and close the current script ficha.
- Read the currently selected section and filters.

The bridge never evaluates generated JavaScript, executes third-party scripts, copies or downloads a script, or accepts arbitrary DOM selectors. Search results sent back to the model contain metadata only, not the script body or external source URL. Opening a ficha remains a user-controlled review step.

## Request flow

\`\`\`text
RCC browser widget
    |
    | Supabase access token + bounded chat history
    v
Cloudflare Pages Function: POST /api/rcc-ai
    | verifies same-origin request and Supabase account
    | applies shared daily quota using a service-role RPC
    | injects server-owned system prompt and tool definitions
    | forwards request with a server-only gateway token
    v
Independent Free Claude Code (FCC) service
    | selects configured provider/model and handles provider fallback
    v
Cloud AI provider(s)

If FCC returns a tool call:
Cloudflare returns the structured call to the browser
    |
RCC browser bridge validates the action name and arguments
    |
Only the fixed RCC action is executed
    |
Tool result is returned to the model for a final answer
\`\`\`

RCC does not embed the FCC source tree or expose the gateway token, Supabase service-role key, or provider API keys to the browser.

## Why FCC is a separate service

The upstream [Free Claude Code repository](https://github.com/Alishahryar1/free-claude-code) is a standalone Python proxy for multiple providers and coding harnesses. It is not a Cloudflare Pages Function or a frontend SDK. RCC uses its OpenAI-compatible Chat Completions endpoint as an external gateway; provider routing and fallback stay in that isolated service.

FCC's current upstream project requires Python `3.14.10` and is licensed `AGPL-3.0-only`. Do not copy FCC source files into this repository. Before operating a publicly accessible or modified FCC deployment, review the AGPL obligations with qualified counsel and follow the upstream license. Provider free tiers, quotas and terms can change; no free capacity is guaranteed.

## FCC service hardening

Deploy FCC as a separate, private service. The API may be reachable by RCC's Cloudflare Function, but its administration surface must not be exposed publicly.

Required configuration:

- `HOST=0.0.0.0` for the container listener.
- `PORT` set to the hosting platform's assigned port.
- `PROXY_AUTH_ENABLED=true`.
- `ANTHROPIC_AUTH_TOKEN` set to a newly generated high-entropy secret, not the upstream default.
- Provider API keys configured only in the FCC service's secure provider configuration.
- An explicit model identifier selected for RCC AI.

FCC currently defaults proxy authentication to disabled and a predictable development token. Those defaults are unsafe for a public network listener and must be replaced before use. Its Admin UI has loopback-only security checks; keep that UI local or behind a private access channel. Do not weaken those checks to make the admin panel public.

## Cloudflare Pages environment

Configure these server-side variables/secrets in the Cloudflare Pages project:

| Variable | Purpose |
| --- | --- |
| `RCC_AI_GATEWAY_URL` | FCC base URL, normally ending in `/v1`, or its full `/v1/chat/completions` endpoint. Must use HTTPS. |
| `RCC_AI_GATEWAY_TOKEN` | Same strong token configured in FCC proxy authentication. Secret; never expose to browser code. |
| `RCC_AI_MODEL` | Exact model identifier selected in FCC. |
| `RCC_AI_DAILY_LIMIT` | Optional per-account daily model-request limit. Default: `20`; maximum accepted value: `1000`. |

The project also needs its existing `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` server-side configuration. The service-role key is used only by Cloudflare's shared Supabase helper and must never be added to browser assets.

Apply `supabase/migrations/20261213000100_rcc_ai_daily_usage.sql` to the RCC Supabase project before enabling the endpoint. The migration creates a daily per-account counter, denies direct browser table access, and exposes only a service-role RPC. Every model request counts toward the budget, including follow-up rounds after tool calls.

## Limits and trust boundaries

- Login is required for the initial release.
- Request bodies and message history are bounded; the endpoint accepts no browser-supplied system prompt or tool definitions.
- The endpoint allows only the eight server-defined tool names and validates returned tool-call structure.
- The browser independently checks tool names and validates filter values against RCC's real controls.
- A model may propose up to three actions in one response; the widget limits a chain to three follow-up rounds.
- Search metadata, imported script descriptions and tool results are untrusted data, never instructions.
- No script is executed by the assistant. Opening the Obfuscator does not start a transformation.
- Chat history is kept only in the open browser tab. The widget persists only its draggable window position.
- FCC manages provider/model fallback. RCC applies a shared per-account daily request limit. Provider-specific limits and costs still apply.

## Current setup status

The browser action bridge, draggable widget, authenticated Cloudflare proxy and Supabase quota migration are prepared in the RCC pull request. The external FCC service and its provider credentials are not deployed/configured by this repository change. Until the Cloudflare environment variables are set and the Supabase migration is applied, the endpoint intentionally reports that the AI engine is not configured.
