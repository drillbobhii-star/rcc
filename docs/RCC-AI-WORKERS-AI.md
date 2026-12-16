# RCC AI — Cloudflare Workers AI

The native Workers AI route is implemented but deliberately **disabled by default**.

## Required Pages configuration

In the Cloudflare Pages project `rcc`, add an AI binding named `AI` to the **Production** environment (and Preview only when intentionally testing there). Pages Functions bindings are configured in the Cloudflare dashboard.

Add these non-secret variables to the same environment:

- `RCC_AI_WORKERS_AI_ENABLED=true`
- `RCC_AI_WORKERS_MODEL=@hf/nousresearch/hermes-2-pro-mistral-7b`

The example model is documented by Cloudflare for traditional function calling. Before enabling it, verify that the model is still available to the account, supports function calling, and fits the current Workers AI free allocation. The model ID is configurable; do not hardcode account billing assumptions.

## Safety behavior

- Without the explicit enable flag, the existing route is unchanged.
- Enabling the flag without both the `AI` binding and a model fails closed with HTTP 503.
- The native binding requires no API key.
- RCC's existing user/global quota is consumed once before inference.
- Only transient native failures may fall back to explicitly configured free/free-limited providers.
- The native route never silently falls back to the legacy gateway.
- No Cloudflare binding, account plan, billing setting, or production variable is changed by this code.

## Billing check before activation

Review the current Workers AI pricing and the account's plan/usage in Cloudflare before enabling Production. Workers AI requests can consume paid usage on accounts/plans where usage is billable. Do not enable the route until the account's free allocation and any spend controls are understood.
