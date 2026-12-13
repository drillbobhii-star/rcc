export type RccAiGateway = {
  id: "free-claude-code" | "legacy";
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

export type RccAiGatewayResult = {
  payload: GatewayPayload | null;
  status?: number;
};

const MAX_RESPONSE_LENGTH = 24_000;
const DEFAULT_TIMEOUT_MS = 45_000;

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
 * Resolve the Free-Claude-Code API first. Existing single-gateway settings
 * remain available only when no FCC setting has been supplied.
 */
export function resolveRccAiGateway(
  env: Record<string, string | undefined>
): RccAiGateway | null {
  const fccUrl = env.RCC_AI_FCC_URL?.trim();
  const fccToken = env.RCC_AI_FCC_TOKEN?.trim();
  const fccModel = env.RCC_AI_FCC_MODEL?.trim();
  const fccConfigured = Boolean(fccUrl || fccToken || fccModel);

  if (fccConfigured) {
    const endpoint = fccUrl ? normalizeEndpoint(fccUrl) : null;
    if (!endpoint || !fccToken || !fccModel) return null;
    return { id: "free-claude-code", endpoint, token: fccToken, model: fccModel };
  }

  const legacyUrl = env.RCC_AI_GATEWAY_URL?.trim();
  const legacyToken = env.RCC_AI_GATEWAY_TOKEN?.trim();
  const legacyModel = env.RCC_AI_MODEL?.trim();
  const legacyEndpoint = legacyUrl ? normalizeEndpoint(legacyUrl) : null;

  if (!legacyEndpoint || !legacyToken || !legacyModel) return null;
  return { id: "legacy", endpoint: legacyEndpoint, token: legacyToken, model: legacyModel };
}

export function rccAiGatewayTimeout(env: Record<string, string | undefined>): number {
  const configured = Number.parseInt(env.RCC_AI_GATEWAY_TIMEOUT_MS || "", 10);
  if (!Number.isFinite(configured)) return DEFAULT_TIMEOUT_MS;
  return Math.max(5_000, Math.min(90_000, configured));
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

export async function requestRccAiGateway(
  gateway: RccAiGateway,
  requestBody: Record<string, unknown>,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetcher: typeof fetch = fetch
): Promise<RccAiGatewayResult> {
  try {
    const response = await fetcher(gateway.endpoint, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + gateway.token,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({ ...requestBody, model: gateway.model, stream: false }),
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (!response.ok) return { payload: null, status: response.status };

    const declaredLength = Number(response.headers.get("content-length") || 0);
    const responseText = declaredLength > MAX_RESPONSE_LENGTH
      ? null
      : await readLimitedResponse(response);
    if (responseText === null) return { payload: null, status: 502 };

    let payload: GatewayPayload;
    try {
      payload = JSON.parse(responseText) as GatewayPayload;
    } catch {
      return { payload: null, status: 502 };
    }

    const candidate = payload?.choices?.[0]?.message;
    if (!candidate || candidate.role !== "assistant") {
      return { payload: null, status: 502 };
    }

    return { payload, status: response.status };
  } catch {
    return { payload: null, status: 503 };
  }
}
