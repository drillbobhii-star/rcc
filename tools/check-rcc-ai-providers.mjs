import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../functions/_shared/rcc-ai-providers.ts", import.meta.url), "utf8");
const adapterSource = await readFile(new URL("../functions/_shared/rcc-ai-provider-adapter.ts", import.meta.url), "utf8");

assert.match(source, /export type RccAiFreeTier/);
assert.match(source, /"free_limited"/);
assert.match(source, /tier !== "free" && tier !== "free_limited"/);
assert.match(source, /_ENABLED"\] !== "true"/);
assert.match(source, /normalizeRccAiProviderEndpoint/);
assert.match(source, /url\.protocol !== "https:"/);
assert.match(source, /MAX_PROVIDERS = 12/);
assert.match(source, /summarizeRccAiProviderRegistry/);
assert.doesNotMatch(source, /console\.(log|info).*apiKey/i);

console.log("RCC AI free-only provider registry checks passed.");

assert.match(source, /inspectRccAiProviderConfiguration/);
assert.match(source, /apiKeyConfigured/);
assert.match(source, /eligible: reason === "ready"/);
assert.match(source, /reason = "missing_key"/);

assert.match(adapterSource, /export type RccAiProviderFailure/);
assert.match(adapterSource, /failure: "upstream_http_error"/);
assert.match(adapterSource, /failure, errorName/);
assert.match(adapterSource, /"timeout"/);
assert.match(adapterSource, /"network_error"/);
assert.match(adapterSource, /failure: "invalid_upstream_response"/);
assert.match(adapterSource, /failure: "response_too_large"/);
