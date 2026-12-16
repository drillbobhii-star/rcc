import type { RccAiProvider } from "./rcc-ai-providers";

type ProviderPayload = {
  choices?: Array<{ message?: { role?: string; content?: unknown; tool_calls?: unknown } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};

export type RccAiProviderFailure =
  | "provider_config_invalid"
  | "request_serialization_failed"
  | "request_too_large"
  | "upstream_http_error"
  | "response_too_large"
  | "invalid_upstream_response"
  | "timeout"
  | "network_error";

export type RccAiProviderResult = {
  payload: ProviderPayload | null;
  status: number;
  failure?: RccAiProviderFailure;
  errorName?: string;
};

const MAX_REQUEST_LENGTH = 32_000;
const MAX_RESPONSE_LENGTH = 24_000;
const DEFAULT_TIMEOUT_MS = 45_000;

/**
 * First protocol adapter: OpenAI-compatible Chat Completions.
 * Endpoints must come from operator-controlled environment config, never user input.
 * Redirects are disabled so an upstream cannot redirect the worker to another host.
 */
export async function requestRccAiProvider(
  provider: RccAiProvider,
  requestBody: Record<string, unknown>,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetcher: typeof fetch = fetch
): Promise<RccAiProviderResult> {
  if (
    provider.protocol !== "openai-chat-completions" ||
    (provider.tier !== "free" && provider.tier !== "free_limited") ||
    provider.enabled !== true ||
    !provider.endpoint.startsWith("https://") ||
    !provider.apiKey ||
    !provider.model
  ) return { payload: null, status: 503, failure: "provider_config_invalid" };

  let serialized: string;
  try {
    serialized = JSON.stringify({ ...requestBody, model: provider.model, stream: false });
  } catch {
    return { payload: null, status: 400, failure: "request_serialization_failed" };
  }
  if (serialized.length > MAX_REQUEST_LENGTH) return { payload: null, status: 413, failure: "request_too_large" };

  try {
    const response = await fetcher(provider.endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + provider.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: serialized,
      signal: AbortSignal.timeout(Math.max(5_000, Math.min(90_000, timeoutMs)))
    });

    if (!response.ok) return { payload: null, status: response.status, failure: "upstream_http_error" };

    const declaredLength = Number(response.headers.get("content-length") || 0);
    if (declaredLength > MAX_RESPONSE_LENGTH) {
      await response.body?.cancel();
      return { payload: null, status: 502, failure: "response_too_large" };
    }

    const reader = response.body?.getReader();
    if (!reader) return { payload: null, status: 502, failure: "invalid_upstream_response" };

    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > MAX_RESPONSE_LENGTH) {
          await reader.cancel();
          return { payload: null, status: 502, failure: "response_too_large" };
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    let payload: ProviderPayload;
    try {
      payload = JSON.parse(new TextDecoder().decode(bytes)) as ProviderPayload;
    } catch {
      return { payload: null, status: 502, failure: "invalid_upstream_response" };
    }

    const message = payload?.choices?.[0]?.message;
    if (!message || message.role !== "assistant") return { payload: null, status: 502, failure: "invalid_upstream_response" };
    return { payload, status: response.status };
  } catch (error) {
    // Keep diagnostics categorical: never return upstream URLs, response bodies,
    // provider error text, or credentials to callers.
    const errorName = error instanceof Error ? error.name : "UnknownError";
    const failure = errorName === "AbortError" || errorName === "TimeoutError"
      ? "timeout"
      : "network_error";
    return { payload: null, status: 503, failure, errorName };
  }
}
