# RCC AI → Free-Claude-Code integration

RCC keeps its own chat widget, conversation/tool loop, authentication, quota checks, and safe catalog actions. Free-Claude-Code (FCC) is the separate model gateway: it owns provider credentials, model selection, provider retries, and fallback models.

FCC is **not vendored into RCC** and is not the same thing as a small router written inside the Cloudflare Function. RCC calls FCC's OpenAI-compatible Chat Completions API over HTTPS.

## Cloudflare Pages environment

Configure these variables for the Pages Function:

- `RCC_AI_FCC_URL`: public HTTPS base URL of the FCC service. It may end in `/v1` or `/v1/chat/completions`.
- `RCC_AI_FCC_TOKEN`: Cloudflare secret matching the FCC proxy bearer token.
- `RCC_AI_FCC_MODEL`: exact model reference listed by FCC, normally `provider-id/model-id`.
- `RCC_AI_GATEWAY_TIMEOUT_MS`: optional request timeout, from 5 to 90 seconds; default 45 seconds.

Example (replace placeholders with the actual hosted FCC service, token, and model):

```text
RCC_AI_FCC_URL=https://<your-fcc-host>/v1
RCC_AI_FCC_TOKEN=<same-secret-as-fcc-proxy-auth>
RCC_AI_FCC_MODEL=<provider-id>/<model-id>
RCC_AI_GATEWAY_TIMEOUT_MS=45000
```

The function converts a base `/v1` URL to `/v1/chat/completions`. Provider keys remain inside FCC and are never copied into RCC or exposed to the browser.

## FCC service requirements

The local default shown in FCC's documentation (127.0.0.1:8082) is only reachable from the same machine. A production RCC deployment therefore needs FCC on a separate, persistent host with a public HTTPS endpoint reachable from Cloudflare Pages.

For that service:

- Bind the server to the host's assigned interface and port (`HOST=0.0.0.0`, `PORT=<platform-port>`).
- Set `FCC_OPEN_BROWSER=false` in a headless container.
- Enable `PROXY_AUTH_ENABLED=true`.
- Set `ANTHROPIC_AUTH_TOKEN` to a newly generated, high-entropy secret. Do not keep FCC's development default.
- Configure provider API keys and the primary model inside FCC, then add the ordered fallback models in FCC's Model Config.
- Do not expose FCC's Admin interface publicly. FCC documents that its Admin surfaces are loopback-only; manage it through a secure local/administrative path.

RCC sends the bearer token as the API key to FCC. Keep the matching value only in Cloudflare's encrypted secret store and FCC's private environment.

## Request behavior

1. RCC verifies the signed-in user and consumes its existing daily user/global quota.
2. RCC sends the conversation and the existing RCC function-tool definitions to FCC's `POST /v1/chat/completions`.
3. FCC routes the model request using its configured provider and fallback model list.
4. RCC validates the assistant response and continues its existing tool loop. RCC catalog tools still execute inside RCC; FCC does not receive database credentials or direct catalog access.

The client asks for a non-streaming Chat Completions response so the existing RCC tool loop can validate and consume the complete tool-call object. The response is capped while it is read.

## Backward compatibility

When all three `RCC_AI_FCC_*` variables are absent, the existing single-gateway variables `RCC_AI_GATEWAY_URL`, `RCC_AI_GATEWAY_TOKEN`, and `RCC_AI_MODEL` remain supported. A partially configured FCC connection fails closed rather than silently falling back to another service.

## License and availability

FCC's upstream repository declares AGPL-3.0-only. Keep FCC as a separately deployed upstream service; review its license before modifying, embedding, or redistributing it. Provider free tiers, quotas, and availability are controlled by the providers and can change.
