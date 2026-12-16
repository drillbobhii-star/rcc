import type { RccAiProvider } from "./rcc-ai-providers";
import { requestRccAiProvider, type RccAiProviderResult } from "./rcc-ai-provider-adapter";

export type RccAiProviderRouteResult = RccAiProviderResult & {
  providerId: string | null;
  attempts: number;
};

const MAX_PROVIDER_ATTEMPTS = 3;
const DEFAULT_TIMEOUT_MS = 45_000;

/** Only overloads and upstream availability failures may trigger a fallback. */
function isRetryableProviderStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || (status >= 500 && status <= 599);
}

/**
 * Tries at most three explicitly enabled free providers in priority order.
 * The caller consumes the user's quota once before entering this router;
 * provider fallbacks never consume additional RCC quota or execute tools.
 */
export async function requestRccAiProviders(
  providers: RccAiProvider[],
  requestBody: Record<string, unknown>,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetcher: typeof fetch = fetch
): Promise<RccAiProviderRouteResult> {
  const candidates = providers
    .filter(provider =>
      provider.enabled === true &&
      (provider.tier === "free" || provider.tier === "free_limited") &&
      provider.protocol === "openai-chat-completions"
    )
    .slice(0, MAX_PROVIDER_ATTEMPTS);

  if (!candidates.length) return { payload: null, status: 503, failure: "provider_config_invalid", providerId: null, attempts: 0 };

  let last: RccAiProviderResult = { payload: null, status: 503 };
  let lastProviderId: string | null = null;
  let attempts = 0;

  for (const provider of candidates) {
    attempts += 1;
    lastProviderId = provider.id;
    last = await requestRccAiProvider(provider, requestBody, timeoutMs, fetcher);

    if (last.payload) {
      return { ...last, providerId: provider.id, attempts };
    }

    if (!isRetryableProviderStatus(last.status)) break;

    if (attempts < candidates.length) {
      // Provider ID and HTTP status are safe operational metadata; never log secrets or prompts.
      console.warn("[RCC AI] Free provider unavailable; trying next provider.", provider.id, last.status);
    }
  }

  return { ...last, providerId: lastProviderId, attempts };
}
