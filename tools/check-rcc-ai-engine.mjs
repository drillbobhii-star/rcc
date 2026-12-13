import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const [engine, api, widget] = await Promise.all([
  read("functions/_shared/rcc-ai-engine.ts"),
  read("functions/api/rcc-ai.ts"),
  read("assets/rcc-ai-widget.js")
]);

assert.match(engine, /RCC_AI_FCC_URL/);
assert.match(engine, /RCC_AI_FCC_TOKEN/);
assert.match(engine, /RCC_AI_FCC_MODEL/);
assert.match(engine, /resolveRccAiGateway/);
assert.match(engine, /requestRccAiGateway/);
assert.match(engine, /rccAiGatewayTimeout/);
assert.match(engine, /MAX_RESPONSE_LENGTH/);
assert.match(engine, /reader\.cancel\(\)/);
assert.match(engine, /declaredLength > MAX_RESPONSE_LENGTH/);
assert.match(engine, /stream: false/);
assert.match(engine, /RCC_AI_GATEWAY_URL/);
assert.match(engine, /RCC_AI_GATEWAY_TOKEN/);
assert.match(api, /requestRccAiGateway/);
assert.match(api, /resolveRccAiGateway/);
assert.match(api, /rccAiGatewayTimeout/);
assert.match(widget, /fetch\('\/api\/rcc-ai'/);
assert.doesNotMatch(widget, /RCC_AI_FCC_TOKEN|RCC_AI_GATEWAY_TOKEN/);

console.log("RCC AI → Free-Claude-Code integration checks passed.");
