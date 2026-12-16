import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const adapter = await readFile(new URL("../functions/_shared/rcc-ai-workers.ts", import.meta.url), "utf8");
const api = await readFile(new URL("../functions/api/rcc-ai.ts", import.meta.url), "utf8");

assert.match(adapter, /export async function requestRccAiWorkersAi/);
assert.match(adapter, /binding\.run\(model/);
assert.match(adapter, /tools\.push\(\{/);
assert.match(adapter, /parameters: definition\.parameters/);
assert.match(adapter, /normalizeToolCalls/);
assert.match(adapter, /role: "assistant"/);
assert.match(adapter, /status: 503/);
assert.doesNotMatch(adapter, /fetch\(|apiKey|Authorization/i);

assert.match(api, /RCC_AI_WORKERS_AI_ENABLED/);
assert.match(api, /RCC_AI_WORKERS_MODEL/);
assert.match(api, /workersAiRequested && Boolean\(env\.AI\)/);
assert.match(api, /requestRccAiWorkersAi\(env\.AI!/);
assert.match(api, /Never fall back to the legacy paid gateway/);
assert.ok(api.indexOf("rcc_consume_ai_quota_once") < api.indexOf("await requestRccAiWorkersAi"));

console.log("RCC AI native Workers AI adapter checks passed.");
