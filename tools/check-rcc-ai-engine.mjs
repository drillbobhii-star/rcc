import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const [engine, api, widget] = await Promise.all([
  read("functions/_shared/rcc-ai-engine.ts"),
  read("functions/api/rcc-ai.ts"),
  read("assets/rcc-ai-widget.js")
]);

assert.match(engine, /RCC_AI_PROVIDER_ORDER/);
assert.match(engine, /RCC_AI_PROVIDER_.*_URL/);
assert.match(engine, /RCC_AI_PROVIDER_.*_TOKEN/);
assert.match(engine, /RCC_AI_PROVIDER_.*_MODEL/);
assert.match(engine, /RCC_AI_GATEWAY_URL/);
assert.match(engine, /RCC_AI_GATEWAY_TOKEN/);
assert.match(engine, /MAX_PROVIDERS = 3/);
assert.match(engine, /AbortSignal\.timeout\(timeoutMs\)/);
assert.match(engine, /shouldTryNextProvider/);
assert.match(engine, /status >= 400/);
assert.match(engine, /readLimitedResponse/);
assert.match(engine, /reader\.cancel\(\)/);
assert.match(engine, /declaredLength > MAX_RESPONSE_LENGTH/);
assert.match(engine, /responseText\.length > MAX_RESPONSE_LENGTH/);
assert.match(engine, /candidate\.role !== "assistant"/);
assert.match(api, /requestRccAiWithFallback/);
assert.match(api, /resolveRccAiProviders/);
assert.match(api, /rccAiProviderTimeout/);
assert.match(widget, /fetch\('\/api\/rcc-ai'/);
assert.doesNotMatch(widget, /RCC_AI_PROVIDER_|RCC_AI_GATEWAY_TOKEN/);

console.log("RCC AI provider engine checks passed.");
