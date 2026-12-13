export type RccAiProvider = {
  id: string;
  endpoint: string;
  token: string;
  model: string;
};

type GatewayPayload = {
  choices?: Array<{
    message?: {
      role?: string;
      content?: unknown;
      tool_calls?: unknown;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
};

export type RccAiProviderAttempt = {
  provider: string;
  outcome: "http" | "network" | "invalid";
  status?: number;
};

export type RccAiRouteResult = {
  payload: GatewayPayload | null;
  providerId: string | null;
  attempts: RccAiProviderAttempt[];
  status?: number;
};

const MAX_PROVIDERS = 3;
const MAX_RESPONSE_LENGTH = 24_000;
const DEFAULT_TIMEOUT_MS = 15_000;

function cleanProviderId(value: string): string | null {
  const id = value.trim().toLowerCase();
  return /^[a-z0-9_-]{1,32}$/.test(id) ? id : null;
}

function normalizeEndpoint(raw: string): string | null {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".localhost") ||
      host === "::1" ||
      host.startsWith("[")
    ) return null;

    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const octets = ipv4.slice(1).map(Number);
      if (
        octets.some(part => part > 255) ||
        octets[0] === 10 ||
        octets[0] === 127 ||
        octets[0] === 0 ||
        (octets[0] === 169 && octets[1] === 254) ||
        (octets[0] === 192 && octets[1] === 168) ||
        (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
      ) return null;
    }

    const path = url.pathname.replace(/\/+$/, "");
    if (path.endsWith("/v1/chat/completions")) url.pathname = path;
    else if (path.endsWith("/v1")) url.pathname = path + "/chat/completions";
    else url.pathname = path + "/v1/chat/completions";
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Resolves an ordered list of OpenAI-compatible providers from Cloudflare
 * environment variables. Legacy RCC_AI_GATEWAY_* variables remain supported.
 *
 * Example:
 * RCC_AI_PROVIDER_ORDER=gemini,groq
 * RCC_AI_PROVIDER_GEMINI_URL=https://generativelanguage.googleapis.com/v1beta/openai
 * RCC_AI_PROVIDER_GEMINI_TOKEN=<secret>
 * RCC_AI_PROVIDER_GEMINI_MODEL=<model>
 */
export function resolveRccAiProviders(env: Record<string, string | undefined>): RccAiProvider[] {
  const configuredOrder = env.RCC_AI_PROVIDER_ORDER?.trim();

  if (!configuredOrder) {
    const endpoint = env.RCC_AI_GATEWAY_URL ? normalizeEndpoint(env.RCC_AI_GATEWAY_URL) : null;
    const token = env.RCC_AI_GATEWAY_TOKEN?.trim();
    const model = env.RCC_AI_MODEL?.trim();
    return endpoint && token && model
      ? [{ id: "legacy", endpoint, token, model }]
      : [];
  }

  const providers: RccAiProvider[] = [];
  const seen = new Set<string>();

  for (const rawId of configuredOrder.split(",")) {
    const id = cleanProviderId(rawId);
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const suffix = id.toUpperCase().replace(/-/g, "_");
    const endpointRaw = env["RCC_AI_PROVIDER_" + suffix + "_URL"]?.trim();
    const token = env["RCC_AI_PROVIDER_" + suffix + "_TOKEN"]?.trim();
    const model = env["RCC_AI_PROVIDER_" + suffix + "_MODEL"]?.trim();
    const endpoint = endpointRaw ? normalizeEndpoint(endpointRaw) : null;

    if (!endpoint || !token || !model) continue;
    providers.push({ id, endpoint, token, model });
    if (providers.length >= MAX_PROVIDERS) break;
  }

  return providers;
}

export function rccAiProviderTimeout(env: Record<string, string | undefined>): number {
  const configured = Number.parseInt(env.RCC_AI_PROVIDER_TIMEOUT_MS || "", 10);
  if (!Number.isFinite(configured)) return DEFAULT_TIMEOUT_MS;
  return Math.max(5_000, Math.min(30_000, configured));
}

function shouldTryNextProvider(status: number): boolean {
  // These indicate a malformed request that will be identical at every provider.
  return Number.isInteger(status) && status >= 400;
}

async function readLimitedResponse(response: Response): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) return "";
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
        return null;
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
  return new TextDecoder().decode(bytes);
}

export async function requestRccAiWithFallback(
  providers: RccAiProvider[],
  requestBody: Record<string, unknown>,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetcher: typeof fetch = fetch
): Promise<RccAiRouteResult> {
  const attempts: RccAiProviderAttempt[] = [];
  let lastStatus: number | undefined;

  for (let index = 0; index < providers.length; index++) {
    const provider = providers[index];

    try {
      const response = await fetcher(provider.endpoint, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + provider.token,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({ ...requestBody, model: provider.model }),
        signal: AbortSignal.timeout(timeoutMs)
      });

      if (!response.ok) {
        lastStatus = response.status;
        attempts.push({ provider: provider.id, outcome: "http", status: response.status });
        if (index + 1 < providers.length && shouldTryNextProvider(response.status)) continue;
        break;
      }

      const declaredLength = Number(response.headers.get("content-length") || 0);
      const responseText = declaredLength > MAX_RESPONSE_LENGTH
        ? null
        : await readLimitedResponse(response);
      if (responseText === null) {
        attempts.push({ provider: provider.id, outcome: "invalid" });
        lastStatus = 502;
        if (index + 1 < providers.length) continue;
        break;
      }

      let payload: GatewayPayload;
      try {
        payload = JSON.parse(responseText) as GatewayPayload;
      } catch {
        attempts.push({ provider: provider.id, outcome: "invalid" });
        lastStatus = 502;
        if (index + 1 < providers.length) continue;
        break;
      }

      const candidate = payload?.choices?.[0]?.message;
      if (!candidate || candidate.role !== "assistant") {
        attempts.push({ provider: provider.id, outcome: "invalid" });
        lastStatus = 502;
        if (index + 1 < providers.length) continue;
        break;
      }

      attempts.push({ provider: provider.id, outcome: "http", status: response.status });
      return { payload, providerId: provider.id, attempts };
    } catch {
      attempts.push({ provider: provider.id, outcome: "network" });
      lastStatus = 503;
      if (index + 1 < providers.length) continue;
      break;
    }
  }

  return { payload: null, providerId: null, attempts, status: lastStatus || 503 };
}
