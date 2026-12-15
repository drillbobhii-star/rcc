/**
 * RCC AI provider registry foundation.
 *
 * This module is deliberately not wired into the request path yet. A provider
 * is eligible only when its operator has explicitly classified it as free or
 * free-with-limits. Trials, paid plans and unknown pricing are never eligible.
 */

export type RccAiFreeTier = "free" | "free_limited" | "trial" | "paid" | "unknown";
export type RccAiProviderProtocol = "openai-chat-completions";

export type RccAiProvider = {
  id: string;
  protocol: RccAiProviderProtocol;
  endpoint: string;
  apiKey: string;
  model: string;
  tier: RccAiFreeTier;
  priority: number;
  enabled: boolean;
};

export type RccAiProviderCandidate = Omit<RccAiProvider, "endpoint"> & {
  endpoint: string | null;
};

const PROVIDER_ID = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const MAX_PROVIDERS = 12;

/** Reject insecure, local and private-network endpoints before any request. */
export function normalizeRccAiProviderEndpoint(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase();
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "::1" ||
      host.startsWith("[")
    ) return null;

    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const octets = ipv4.slice(1).map(Number);
      if (
        octets.some(part => part > 255) ||
        octets[0] === 0 || octets[0] === 10 || octets[0] === 127 ||
        (octets[0] === 169 && octets[1] === 254) ||
        (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
        (octets[0] === 192 && octets[1] === 168)
      ) return null;
    }

    const path = url.pathname.replace(/\/+$/, "");
    url.pathname = path.endsWith("/v1/chat/completions")
      ? path
      : path.endsWith("/v1")
        ? path + "/chat/completions"
        : path + "/v1/chat/completions";
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Environment contract:
 * RCC_AI_PROVIDER_IDS=provider_a,provider_b
 * RCC_AI_PROVIDER_<ID>_URL / _KEY / _MODEL / _TIER / _PRIORITY / _ENABLED
 *
 * Only explicitly enabled providers classified as free/free_limited are
 * returned. Trial, paid and unknown tiers remain excluded by default.
 */
export function resolveRccAiProviderRegistry(
  env: Record<string, string | undefined>
): RccAiProvider[] {
  const ids = (env.RCC_AI_PROVIDER_IDS || "")
    .split(",")
    .map(id => id.trim().toLowerCase())
    .filter((id, index, all) => Boolean(id) && all.indexOf(id) === index)
    .filter(id => PROVIDER_ID.test(id))
    .slice(0, MAX_PROVIDERS);

  const providers: RccAiProvider[] = [];
  for (const id of ids) {
    const prefix = "RCC_AI_PROVIDER_" + id.toUpperCase().replace(/-/g, "_");
    const tier = env[prefix + "_TIER"] || "unknown";
    if (tier !== "free" && tier !== "free_limited") continue;
    if (env[prefix + "_ENABLED"] !== "true") continue;

    const endpoint = normalizeRccAiProviderEndpoint(env[prefix + "_URL"] || "");
    const apiKey = env[prefix + "_KEY"]?.trim() || "";
    const model = env[prefix + "_MODEL"]?.trim() || "";
    if (!endpoint || !apiKey || !model) continue;

    const priorityValue = Number.parseInt(env[prefix + "_PRIORITY"] || "100", 10);
    providers.push({
      id,
      protocol: "openai-chat-completions",
      endpoint,
      apiKey,
      model,
      tier,
      priority: Number.isFinite(priorityValue) ? Math.max(0, Math.min(10000, priorityValue)) : 100,
      enabled: true
    });
  }

  return providers.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
}

/** Return a safe public status; never expose endpoints, model keys or secrets. */
export function summarizeRccAiProviderRegistry(providers: RccAiProvider[]): Array<{
  id: string;
  tier: "free" | "free_limited";
  protocol: RccAiProviderProtocol;
}> {
  return providers.map(({ id, tier, protocol }) => ({ id, tier: tier as "free" | "free_limited", protocol }));
}
