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

const PROVIDER_ID = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const MAX_PROVIDERS = 12;

/** Reject insecure, local and private-network endpoints before any request. */
export function normalizeRccAiProviderEndpoint(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase();

    // Only DNS hostnames are accepted. Literal IPv4/IPv6 endpoints are rejected
    // entirely, covering loopback, private, link-local, mapped and reserved ranges.
    const isIpv4Literal = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !host.includes(".") ||
      isIpv4Literal ||
      host.includes(":") ||
      host.startsWith("[") ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".test") ||
      host.endsWith(".example") ||
      host.endsWith(".invalid")
    ) return null;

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


/**
 * Safe configuration diagnostics for server logs.
 * Reports only presence/eligibility flags; never returns keys or endpoint values.
 */
export function inspectRccAiProviderConfiguration(
  env: Record<string, string | undefined>
): Array<{
  id: string;
  tier: string;
  enabled: boolean;
  endpointConfigured: boolean;
  apiKeyConfigured: boolean;
  modelConfigured: boolean;
  eligible: boolean;
  reason: "ready" | "unsupported_tier" | "disabled" | "invalid_endpoint" | "missing_key" | "missing_model";
}> {
  const ids = (env.RCC_AI_PROVIDER_IDS || "")
    .split(",")
    .map(id => id.trim().toLowerCase())
    .filter((id, index, all) => Boolean(id) && all.indexOf(id) === index)
    .filter(id => PROVIDER_ID.test(id))
    .slice(0, MAX_PROVIDERS);

  return ids.map(id => {
    const prefix = "RCC_AI_PROVIDER_" + id.toUpperCase().replace(/-/g, "_");
    const tier = env[prefix + "_TIER"] || "unknown";
    const enabled = env[prefix + "_ENABLED"] === "true";
    const endpointConfigured = Boolean(normalizeRccAiProviderEndpoint(env[prefix + "_URL"] || ""));
    const apiKeyConfigured = Boolean(env[prefix + "_KEY"]?.trim());
    const modelConfigured = Boolean(env[prefix + "_MODEL"]?.trim());
    let reason: "ready" | "unsupported_tier" | "disabled" | "invalid_endpoint" | "missing_key" | "missing_model" = "ready";

    if (tier !== "free" && tier !== "free_limited") reason = "unsupported_tier";
    else if (!enabled) reason = "disabled";
    else if (!endpointConfigured) reason = "invalid_endpoint";
    else if (!apiKeyConfigured) reason = "missing_key";
    else if (!modelConfigured) reason = "missing_model";

    return {
      id,
      tier,
      enabled,
      endpointConfigured,
      apiKeyConfigured,
      modelConfigured,
      eligible: reason === "ready",
      reason
    };
  });
}


/** Return a safe public status; never expose endpoints, model keys or secrets. */
export function summarizeRccAiProviderRegistry(providers: RccAiProvider[]): Array<{
  id: string;
  tier: "free" | "free_limited";
  protocol: RccAiProviderProtocol;
}> {
  return providers.map(({ id, tier, protocol }) => ({ id, tier: tier as "free" | "free_limited", protocol }));
}
