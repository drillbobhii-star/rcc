import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { stripTypeScriptTypes } from "node:module";

const uuid = "8f14e45f-ea1b-4f2a-8c3d-123456789abc";
const env = { SUPABASE_SERVICE_ROLE_KEY: "test-only" };
const calls = [];

function json(body, status = 200, headers) {
  const result = new Headers(headers);
  result.set("Cache-Control", "private, no-store");
  return Response.json(body, { status, headers: result });
}
function readCookie(request, name) {
  const value = request.headers.get("cookie") || "";
  const entry = value.split(";").map(part => part.trim()).find(part => part.startsWith(name + "="));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}
function appendBrowserCookie(headers, _request, name, value) {
  headers.append("Set-Cookie", name + "=" + encodeURIComponent(value));
}
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function loadHandler(path, extras = {}) {
  let source = readFileSync(path, "utf8").replace(/^import .*;\s*$/gm, "").replace(/^export /gm, "");
  const code = stripTypeScriptTypes(source, { mode: "transform" });
  const names = ["appendBrowserCookie", "json", "readCookie", "supabaseRequest", "UUID_V4", "crypto", "console", ...Object.keys(extras)];
  const values = [appendBrowserCookie, json, readCookie, supabaseRequest, UUID_V4, { randomUUID }, console, ...Object.values(extras)];
  return new Function(...names, code + "\nreturn { onRequest };")(...values);
}

async function supabaseRequest(_env, path, init = {}) {
  calls.push({ path, init });
  if (path.startsWith("browser_journeys?")) return [{ completed: true, state: { section: "games" } }];
  if (path === "rpc/rcc_save_browser_journey") return null;
  if (path.startsWith("workbench_preferences?")) return [{ settings: { motion: "off" }, profiles: ["profile-a"] }];
  if (path === "rpc/rcc_save_workbench_preferences") {
    const body = JSON.parse(init.body);
    return [{ settings: body.p_settings || {}, profiles: body.p_toggle_profile ? [body.p_toggle_profile] : [] }];
  }
  if (path === "rpc/rcc_get_catalog_trends") return [{ id: "demo-script", total: 3, copies: 2, downloads: 1 }];
  if (path.startsWith("catalog_actions?")) return null;
  if (path.startsWith("visitors?")) return null;
  if (path === "rpc/rcc_count_visitors") return 17;
  throw new Error("Unexpected Supabase path: " + path);
}

const journey = loadHandler("functions/api/journey.ts");
const journeyGet = await journey.onRequest({
  request: new Request("https://rcc.test/api/journey", { headers: { cookie: "rcc_journey=" + uuid } }),
  env,
});
assert.deepEqual(await journeyGet.json(), { completed: true, state: { section: "games" } });
assert.match(journeyGet.headers.get("set-cookie"), /HttpOnly|rcc_journey=/);
const journeyPost = await journey.onRequest({
  request: new Request("https://rcc.test/api/journey", {
    method: "POST",
    headers: { origin: "https://rcc.test", cookie: "rcc_journey=" + uuid, "content-type": "application/json" },
    body: JSON.stringify({ completed: true, state: { section: "bad", query: "x".repeat(250), scroll: -8, limit: 9000 } }),
  }),
  env,
});
assert.deepEqual(await journeyPost.json(), { saved: true });
const savedJourney = JSON.parse(calls.at(-1).init.body);
assert.equal(savedJourney.p_completed, true);
assert.equal(savedJourney.p_state.section, "all");
assert.equal(savedJourney.p_state.query.length, 200);
assert.equal(savedJourney.p_state.scroll, 0);
assert.equal(savedJourney.p_state.limit, 1000);
assert.equal((await journey.onRequest({ request: new Request("https://rcc.test/api/journey", { method: "POST", headers: { origin: "https://evil.test" }, body: "{}" }), env })).status, 403);

const workbench = loadHandler("functions/api/workbench.ts");
const workbenchPost = await workbench.onRequest({
  request: new Request("https://rcc.test/api/workbench", {
    method: "POST",
    headers: { origin: "https://rcc.test", cookie: "rcc_workbench=" + uuid, "content-type": "application/json" },
    body: JSON.stringify({ settings: { motion: "off", focus: "invalid" }, toggleProfile: uuid }),
  }),
  env,
});
assert.deepEqual(await workbenchPost.json(), { settings: { motion: "off", focus: "normal" }, profiles: [uuid] });
const workbenchArgs = JSON.parse(calls.at(-1).init.body);
assert.deepEqual(workbenchArgs.p_settings, { motion: "off", focus: "normal" });
assert.equal(workbenchArgs.p_toggle_profile, uuid);

const trends = loadHandler("functions/api/trends.ts", { ids: ["demo-script"] });
const trendsGet = await trends.onRequest({
  request: new Request("https://rcc-3m0.pages.dev/api/trends", { headers: { origin: "https://rcc-3m0.pages.dev" } }),
  env,
});
assert.equal(trendsGet.status, 200);
assert.equal((await trendsGet.json()).items[0].total, 3);
const trendsPost = await trends.onRequest({
  request: new Request("https://preview-42.rcc-3m0.pages.dev/api/trends", {
    method: "POST",
    headers: { origin: "https://preview-42.rcc-3m0.pages.dev", "content-type": "application/json" },
    body: JSON.stringify({ id: "demo-script", action: "download", visitorId: uuid }),
  }),
  env,
});
assert.equal(trendsPost.status, 200);
assert.equal(JSON.parse(calls.at(-1).init.body).script_id, "demo-script");
assert.equal((await trends.onRequest({
  request: new Request("https://rcc-3m0.pages.dev/api/trends", {
    method: "POST",
    headers: { origin: "https://rcc-3m0.pages.dev", "content-type": "application/json" },
    body: JSON.stringify({ id: "not-in-catalog", action: "copy" }),
  }),
  env,
})).status, 400);
assert.equal((await trends.onRequest({
  request: new Request("https://rcc-3m0.pages.dev/api/trends", { headers: { origin: "https://rcc-3m0.pages.dev.attacker.test" } }),
  env,
})).status, 403);
assert.equal((await trends.onRequest({
  request: new Request("https://rcc-3m0.pages.dev/api/trends", { method: "OPTIONS", headers: { origin: "https://rcc-3m0.pages.dev" } }),
  env,
})).status, 204);

const visitors = loadHandler("functions/api/visitors.ts");
const visitorsPost = await visitors.onRequest({
  request: new Request("https://rcc.test/api/visitors", { method: "POST", headers: { origin: "https://rcc.test" } }),
  env,
});
assert.deepEqual(await visitorsPost.json(), { tracked: true });
assert.match(visitorsPost.headers.get("set-cookie"), /rcc_visitor=/);
assert.ok(calls.some(call => call.path.startsWith("visitors?")), "Unique visits must still be saved privately.");
assert.equal(calls.some(call => call.path === "rpc/rcc_count_visitors"), false, "The public endpoint must not fetch or expose aggregate totals.");

const visitorsGet = await visitors.onRequest({
  request: new Request("https://rcc.test/api/visitors", { method: "GET" }),
  env,
});
assert.equal(visitorsGet.status, 405, "Public GET must not reveal visitor totals.");
assert.equal(visitorsGet.headers.get("allow"), "POST");

const visitorsBadOrigin = await visitors.onRequest({
  request: new Request("https://rcc.test/api/visitors", { method: "POST", headers: { origin: "https://evil.test" } }),
  env,
});
assert.equal(visitorsBadOrigin.status, 403);
console.log("Cloudflare legacy API checks passed: journey sanitizing and persistence, workbench settings/favorites, trend origin and ID validation, visitors counter, cookies and method guards.");
