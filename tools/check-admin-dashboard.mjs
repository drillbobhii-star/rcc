import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [html, client, api, migration] = await Promise.all([
  readFile("admin.html", "utf8"),
  readFile("assets/admin-dashboard.js", "utf8"),
  readFile("functions/api/admin-dashboard.ts", "utf8"),
  readFile("supabase/migrations/20261115000300_admin_profile_flags.sql", "utf8"),
]);

assert.match(html, /assets\/admin-dashboard\.js/);
assert.match(html, /rccAdminSupabaseReady/);
assert.match(html, /id="rccAdminShell" hidden/);
assert.match(client, /drillbobhii@gmail\.com/);
assert.match(client, /window\.location\.replace\("\/index\.html"\)/);
assert.match(client, /setInterval\(\(\) => \{ void loadDashboard\(true\); \}, 30000\)/);
assert.match(client, /user\.email, user\.user_id, user\.discord_id/);
assert.doesNotMatch(client, /approvePayment|forceRole|VIP|is_vip/);
assert.doesNotMatch(client, /forceRole/);
assert.match(client, /unlinkDiscord/);
assert.doesNotMatch(html + client, /SUPABASE_SERVICE_ROLE_KEY|RCC_VIP_WEBHOOK_SECRET/);
assert.match(api, /const ADMIN_EMAIL = "drillbobhii@gmail\.com"/);
assert.match(api, /user\.email\?\.trim\(\)\.toLowerCase\(\) !== ADMIN_EMAIL/);
assert.match(api, /SUPABASE_SERVICE_ROLE_KEY/);
assert.doesNotMatch(api, /rcc_kofi_events|rcc_vip_memberships|RCC_VIP_API_URL|is_supporter/);


assert.match(migration, /ADD COLUMN IF NOT EXISTS is_creator boolean/);
assert.match(migration, /ADD COLUMN IF NOT EXISTS has_banner boolean/);
assert.match(html, /admin-premium\.css/);
assert.match(html, /admin-dashboard\\.js\\?v=8/);
assert.match(api, /capabilities: \{ isCreator: true, hasBanner: true \}/);
assert.match(api, /\[field\]: value/);
assert.match(client, /renderSwitch\(user, "is_creator", "Creator", !dashboard\.capabilities\.isCreator\)/);
assert.match(client, /renderSwitch\(user, "has_banner", "Banner", !dashboard\.capabilities\.hasBanner\)/);
assert.match(client, /dashboard\.capabilities\.isCreator/);
assert.doesNotMatch(client, /is_creator: \(currentUser\.email/);


assert.match(html, /data-tab="collectors"/);
assert.match(html, /id="panel-collectors"/);
assert.match(html, /id="refreshCollectors"/);
assert.match(client, /collector-status/);
assert.match(client, /dispatchCollector/);
assert.match(client, /Ejecutar ahora/);
assert.match(html, /id="dispatchSelectedCollectors"/);
assert.match(html, /Buscar ahora/);
assert.match(client, /async function dispatchSelectedCollectors\(button\)/);
assert.match(client, /La programación automática no cambiará/);
assert.match(client, /postAction\(\{ action: "dispatchCollector", collector: id \}\)/);
assert.match(api, /GITHUB_PAT/);
assert.ok(api.includes("/actions/workflows/") && api.includes("/dispatches"));
assert.ok(api.includes("requireAdmin(request, env)"));

assert.ok(api.includes(String.raw`match(/^Bearer\s+(.+)$/i)`), "Admin API must parse a normal Bearer authorization header.");
assert.ok(!api.includes(String.raw`match(/^Bearer\\s+(.+)$/i)`), "Admin API must not double-escape the whitespace matcher.");
assert.match(api, /profiles\?select=\*&order=user_id\.asc/);
assert.match(api, /roblox_username: typeof profile\?\.roblox_username/);
assert.match(api, /roblox_username: typeof profile\?\.roblox_username/);
assert.match(api, /roblox_id: typeof profile\?\.roblox_id/);
assert.match(api, /show_roblox: profile\?\.show_roblox === true/);
assert.match(api, /discord_avatar_hash: getDiscordAvatarHash\(user\)/);
assert.match(api, /identity\.provider === "discord"/);
assert.match(api, /\^\(\?:a_\)\?\[a-f0-9\]\{32\}\$/i);
assert.match(client, /function displayUserName\(user\)/);
assert.match(client, /function avatarCandidates\(user\)/);
assert.match(client, /roblox\.com\/headshot-thumbnail\/image\?userId=/);
assert.match(client, /cdn\.discordapp\.com\/avatars/);
assert.match(client, /user\.roblox_username/);
assert.doesNotMatch(api, /ALTER TABLE|CREATE POLICY|DROP POLICY/);

assert.match(api, /"User-Agent": "RCC-Admin-Panel"/, "Every GitHub API request must identify the RCC admin panel.");
assert.match(api, /async function githubRequest[\s\S]*?"User-Agent": "RCC-Admin-Panel"/);
assert.match(client, /if \(response\.status === 401\) \{/);
assert.doesNotMatch(client, /response\.status === 401 \|\| response\.status === 403/);
assert.match(client, /if \(!response\.ok\) throw new Error\(data\.error/);

console.log("RCC admin dashboard static checks passed.");
