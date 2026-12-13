# RCC AI — Architecture and implementation plan

## Purpose

RCC AI is one conversational assistant available across the main RCC interface, including Roblox Studio, the catalog, and the code laboratory/obfuscator. It is separate from RCC Mensajes (private human support), Rocío ayuda (guides and support forms), and the existing local FAQ guide.

The assistant should do real, bounded UI work when asked: search published catalog entries, navigate to a known RCC section, apply safe catalog filters, open a specific script card, and open or close the local code laboratory.

## Runtime boundaries

1. **RCC client widget** — one lightweight draggable launcher and movable chat panel. It owns the temporary conversation history and displays messages with text-only DOM APIs.
2. **RCC action bridge** — `assets/rcc-ai-actions.js` exposes a short allowlist of typed actions. It is the only layer allowed to call RCC navigation APIs.
3. **Cloudflare Pages endpoint** — `/api/rcc-ai` authenticates/limits requests, validates payload sizes, and forwards model requests. No provider key or gateway token reaches the browser.
4. **Free Claude Code (FCC) gateway** — a separate service, not copied into the public RCC site and not mixed into the Discord bot. RCC calls its OpenAI-compatible Chat Completions route at `/v1/chat/completions`. FCC owns model/provider routing, retries, fallback order, concurrency and provider-side limits.
5. **Providers** — configured only in the private FCC service. RCC pins one configured model/route per request; it does not fan out to every provider in parallel.

## First allowed UI actions

- `get_context`: return the active section, catalog readiness and active filters.
- `search_scripts`: search published metadata and show the matching results in RCC. Results contain only ID, title, game, platform, type, device, sanitized description, tags, executor labels, creation date and verification status.
- `navigate`: open a known section such as catalog, Roblox games, Roblox Studio, trends, Web, Java, FiveM, favorites, recent, executors, profiles or the laboratory.
- `set_filters`: apply only values accepted by the existing RCC controls.
- `open_script`: open a catalog card by its existing script ID.
- `open_obfuscator` / `close_obfuscator`: open or close the local laboratory. The user pastes code manually; the assistant does not insert generated or catalog code.

The model must not receive tools for arbitrary DOM selectors, arbitrary URLs, arbitrary JavaScript, account administration, posting messages, deleting content, or executing a script. The model can recommend a script; a person decides whether to copy or use it.

## FCC integration notes

- Use the OpenAI Chat Completions-compatible endpoint so the web widget can run a bounded function-calling loop.
- Enable FCC proxy bearer authentication and use a long random token stored only as a Cloudflare Pages secret.
- Keep the FCC Admin UI private/loopback-only. Do not expose provider keys, FCC configuration, or administrative endpoints to the browser.
- Test tool calling with each selected model/provider pair. Tool-call support is model/provider dependent; a provider fallback is acceptable only when the fallback model can return valid tool calls.
- Keep FCC's own provider rate limits, retry controls, concurrency limits and ordered fallback configuration enabled. Free-tier availability is not a service guarantee and may change.
- RCC must additionally enforce application-level global and per-user/guest quotas before calling FCC.

## Security and privacy

- Treat user text, catalog descriptions, comments, search snippets and tool arguments as untrusted input.
- Validate action names and every argument against a local allowlist before running a tool.
- Bound message length, history length, tool calls per turn, output size, and request time.
- Never use `eval`, `Function`, remote script injection, or arbitrary URL navigation.
- Do not execute imported Roblox code or run code from a catalog card.
- Keep provider credentials server-side. Do not log bearer tokens, raw authorization headers, or full conversation bodies.
- Keep chat history in the browser session for the initial release; do not persist it in Supabase by default.
- Use the existing RCC account session for authenticated quotas. Guest access, if enabled, must have a stricter quota and a server-generated identifier.

## Interface behavior

- Exactly one RCC AI launcher and one conversation panel. Do not reuse or move the RCC Mensajes launcher.
- Launcher position and panel position may be dragged and saved locally in the browser.
- The panel is created lazily on first open.
- The assistant root must remain visible while `body.lab-open` hides the main catalog; otherwise the obfuscator would make the assistant inaccessible.
- Reduced-motion preference is respected. No animated background effects or additional decorative page layer.

## Delivery sequence

1. **Action bridge** — add safe catalog search, navigation, filter, card-opening and laboratory actions.
2. **Model gateway** — add the Cloudflare endpoint and strict request/quota validation. Read provider URL, token and model only from server-side environment variables.
3. **Chat widget** — add the single draggable assistant UI and bounded tool-calling loop.
4. **Provider configuration** — deploy and harden FCC separately; verify bearer authentication and tool calls using the selected fallback chain.
5. **Regression checks** — test catalog readiness, search results, Studio/game section boundaries, filter validation, card opening, laboratory visibility, mobile drag behavior, rate limits and provider outage fallback.

## Required server-side configuration

- `RCC_AI_GATEWAY_URL`: private/public service base URL for the isolated FCC service.
- `RCC_AI_GATEWAY_TOKEN`: FCC proxy bearer token (secret).
- `RCC_AI_MODEL`: configured FCC model identifier with tested tool-calling support.
- Existing Supabase URL, anon key and service-role secret for session validation and server-side quota accounting.

No provider key, gateway token, fallback list or model configuration is committed to this repository.
