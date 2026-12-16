import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const [widget, bridge, api, migration, requestMigration, index] = await Promise.all([
  read("assets/rcc-ai-widget.js"),
  read("assets/rcc-ai-tools.js"),
  read("functions/api/rcc-ai.ts"),
  read("supabase/migrations/20261213000100_rcc_ai_daily_usage.sql"),
  read("supabase/migrations/20261213000200_rcc_ai_request_idempotency.sql"),
  read("index.html")
]);

assert.match(widget, /id:\s*'rccAIHost'/);
assert.match(widget, /rccAIButton/);
assert.match(widget, /rccAIPanel/);
assert.match(widget, /pointerdown/);
assert.match(widget, /localStorage\.setItem\('rcc\.ai\.position\.v1'/);
assert.match(widget, /getSession\(\)/);
assert.match(widget, /createRequestId\(\)/);
assert.match(widget, /messages:\s*history,\s*requestId/);
assert.match(widget, /fetch\('\/api\/rcc-ai'/);
assert.doesNotMatch(widget, /\.innerHTML\s*=/);
assert.doesNotMatch(widget, /SUPABASE_SERVICE_ROLE_KEY|RCC_AI_GATEWAY_TOKEN|ANTHROPIC_API_KEY|GEMINI_API_KEY/);

for (const name of [
  "rcc_search_catalog", "rcc_navigate", "rcc_apply_filters",
  "rcc_open_script", "rcc_open_obfuscator", "rcc_toggle_filters", "rcc_close_script", "rcc_get_state"
]) {
  assert.ok(bridge.includes(name), "Missing browser action: " + name);
  assert.ok(api.includes(name), "Missing server tool schema: " + name);
}
assert.match(bridge, /Object\.freeze\(\{\s*version:\s*1/);
assert.match(bridge, /La acción solicitada no está permitida/);
assert.doesNotMatch(bridge, /\beval\s*\(|new Function\s*\(/);

assert.match(api, /auth\/v1\/user/);
assert.match(api, /RCC_AI_GATEWAY_TOKEN/);
assert.match(api, /resolveRccAiGateway/);
assert.match(api, /requestRccAiGateway/);
assert.match(api, /rccAiGatewayTimeout/);
assert.match(api, /https:/);
assert.match(api, /rpc\/rcc_consume_ai_quota_once/);
assert.match(api, /body\.requestId/);
assert.match(api, /p_request_id:\s*requestId/);
assert.match(api, /MAX_BODY_LENGTH/);
assert.match(api, /MAX_MESSAGES/);
assert.match(api, /parallel_tool_calls:\s*false/);
assert.match(api, /role !== "assistant"/);
assert.doesNotMatch(api, /request\.json\(\)/);
assert.doesNotMatch(api, /SUPABASE_SERVICE_ROLE_KEY\s*=/);

assert.match(migration, /enable row level security/i);
assert.match(migration, /revoke all on public\.rcc_ai_daily_usage from public, anon, authenticated/i);
assert.match(migration, /auth\.role\(\).*service_role/i);
assert.match(migration, /for update/i);
assert.match(migration, /grant execute on function public\.rcc_consume_ai_quota\(uuid, integer, integer\) to service_role/i);
assert.match(requestMigration, /primary key \(user_id, usage_date, request_id\)/i);
assert.match(requestMigration, /p_max_request_calls integer default 4/i);
assert.match(requestMigration, /v_calls >= v_max_calls/i);
assert.match(requestMigration, /grant execute on function public\.rcc_consume_ai_quota_once\(uuid, uuid, integer, integer, integer\) to service_role/i);

assert.doesNotMatch(index, /assets\/rcc-ai-tools\.js/);
assert.doesNotMatch(index, /assets\/rcc-ai-widget\.js/);
assert.match(index, /assets\/assistant-guide\.js/);
assert.match(api, /RCC_AI_ENABLED\?: string/);
assert.match(api, /env\.RCC_AI_ENABLED !== "true"/);
assert.match(api, /AI_TEMPORARILY_DISABLED/);
assert.ok(api.indexOf("AI_TEMPORARILY_DISABLED") < api.indexOf("verifyActor(request, env)"));


console.log("RCC AI widget, gateway and shared quota checks passed.");
