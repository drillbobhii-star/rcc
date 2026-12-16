import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const router = await readFile(new URL("../functions/_shared/rcc-ai-router.ts", import.meta.url), "utf8");
const api = await readFile(new URL("../functions/api/rcc-ai.ts", import.meta.url), "utf8");

assert.match(router, /MAX_PROVIDER_ATTEMPTS = 3/);
assert.match(router, /status === 408/);
assert.match(router, /status === 425/);
assert.match(router, /status === 429/);
assert.match(router, /status >= 500 && status <= 599/);
assert.match(router, /\.slice\(0, MAX_PROVIDER_ATTEMPTS\)/);
assert.match(router, /provider\.tier === "free" \|\| provider\.tier === "free_limited"/);
assert.doesNotMatch(router, /status === 401|status === 403/);
assert.doesNotMatch(router, /console\.(log|info).*requestBody|console\.(log|info).*apiKey/i);

assert.match(api, /RCC_AI_PROVIDER_IDS/);
assert.match(api, /resolveRccAiProviderRegistry/);
assert.match(api, /requestRccAiProviders/);
assert.match(api, /workersAiRequested = env\.RCC_AI_WORKERS_AI_ENABLED === "true"/);
assert.match(api, /workersAiReady = workersAiRequested && Boolean\(env\.AI\)/);
assert.match(api, /providerIdsConfigured && providers\.length > 0/);
assert.match(api, /!providerIdsConfigured && !workersAiRequested && Boolean\(gateway\)/);
assert.match(api, /if \(!hasRoute\)/);
assert.match(api, /workersAiRequested \? null : resolveRccAiGateway/);
assert.ok(api.indexOf("rcc_consume_ai_quota_once") < api.indexOf("await requestRccAiProviders"));

console.log("RCC AI free-provider router checks passed.");

assert.match(api, /No eligible provider route/);
assert.match(api, /AI_PROVIDER_NOT_CONFIGURED/);
assert.match(api, /providerId,/);
assert.match(api, /AI_PROVIDER_AUTH_FAILED/);
assert.match(api, /AI_PROVIDER_RATE_LIMITED/);
assert.match(api, /providerStatus/);
assert.match(api, /failure,\s*errorName/);
assert.match(api, /upstreamCode/);
assert.match(api, /failedRoutingStep/);
assert.match(api, /retryAfterSeconds/);

const quotaRefundMigration = await readFile(new URL("../supabase/migrations/20261216000100_rcc_ai_refund_failed_quota.sql", import.meta.url), "utf8");
assert.match(api, /async function refundFailedRequestQuota/);
assert.match(api, /if \(!routed\.payload\) \{\s*await refundFailedRequestQuota\(env, actor\.id, requestId\);/);
assert.match(api, /catch \(error\) \{\s*await refundFailedRequestQuota\(env, actor\.id, requestId\);/);
assert.match(api, /rpc\/rcc_refund_ai_quota_once/);
assert.match(quotaRefundMigration, /create or replace function public\.rcc_refund_ai_quota_once/i);
assert.ok((quotaRefundMigration.match(/for update/gi) || []).length >= 3);
assert.match(quotaRefundMigration, /delete from public\.rcc_ai_request_usage/i);
assert.ok((quotaRefundMigration.match(/greatest\(requests_used - 1, 0\)/gi) || []).length === 2);
assert.match(quotaRefundMigration, /revoke all on function public\.rcc_refund_ai_quota_once\(uuid, uuid\) from public, anon, authenticated/i);
assert.match(quotaRefundMigration, /grant execute on function public\.rcc_refund_ai_quota_once\(uuid, uuid\) to service_role/i);

console.log("RCC AI failed-request quota refund checks passed.");
