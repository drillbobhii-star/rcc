import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const adapter = await readFile(new URL("../functions/_shared/rcc-ai-provider-adapter.ts", import.meta.url), "utf8");
const registry = await readFile(new URL("../functions/_shared/rcc-ai-providers.ts", import.meta.url), "utf8");

assert.match(adapter, /requestRccAiProvider/);
assert.match(adapter, /provider\.tier !== "free"/);
assert.match(adapter, /provider\.enabled !== true/);
assert.match(adapter, /redirect: "error"/);
assert.match(adapter, /AbortSignal\.timeout/);
assert.match(adapter, /MAX_REQUEST_LENGTH/);
assert.match(adapter, /MAX_RESPONSE_LENGTH/);
assert.match(adapter, /reader\.cancel\(\)/);
assert.match(adapter, /stream: false/);
assert.match(adapter, /message\.role !== "assistant"/);
assert.doesNotMatch(adapter, /console\.(log|info|error)/);
assert.match(registry, /normalizeRccAiProviderEndpoint/);

console.log("RCC AI provider adapter checks passed.");
