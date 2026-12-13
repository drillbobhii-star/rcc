import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = path => fs.readFileSync(path, 'utf8');
const index = read('index.html');
const actionsSource = read('assets/rcc-ai-actions.js');
const widgetSource = read('assets/rcc-ai-widget.js');
const apiSource = read('functions/api/rcc-ai.ts');
const migration = read('supabase/migrations/20261213000100_rcc_ai_usage_quota.sql');
const docs = read('docs/rcc-ai-architecture.md');
const packageJson = JSON.parse(read('package.json'));

assert.match(index, /assets\/rcc-ai-actions\.js\?v=1" defer/);
assert.match(index, /assets\/rcc-ai-widget\.js\?v=1" defer/);
assert.match(index, /body\.lab-open\s*>\s*:not\(#rccLab\):not\(#rccAiRoot\)/);
assert.match(index, /whenReady:\s*async\s*\(\)/);
assert.match(index, /find:\s*async\s*\(query\s*=\s*''/);
assert.match(index, /applyFilters:\s*\(patch\s*=\s*\{\}\)/);
assert.match(index, /navigate:\s*section\s*=>/);
assert.match(index, /openScript:\s*async\s*id\s*=>/);
assert.match(index, /recent:showRecent,\s*favorites:showFavorites/);

new vm.Script(actionsSource, { filename: 'assets/rcc-ai-actions.js' });
new vm.Script(widgetSource, { filename: 'assets/rcc-ai-widget.js' });
assert.doesNotMatch(actionsSource, /\beval\s*\(|new\s+Function\s*\(/);
assert.doesNotMatch(widgetSource, /\beval\s*\(|new\s+Function\s*\(|\.innerHTML\b/);
assert.doesNotMatch(widgetSource, /rccChatLauncher|rccChatPanel/);
assert.match(widgetSource, /localStorage\.setItem\(STORAGE_KEY/);
assert.match(widgetSource, /PANEL_STORAGE_KEY/);
assert.match(widgetSource, /beginDrag\(event, 'panel'\)/);
assert.match(widgetSource, /target === 'panel'/);
assert.match(widgetSource, /savePanelPosition\(\)/);
assert.match(widgetSource, /fetch\('\/api\/rcc-ai'/);

const calls = [];
const navState = {
  section: 'games', studio: false, view: '', query: '', scroll: 0, limit: 50,
  recent: false, favorites: false, device: 'all', platform: 'all', executor: 'all',
  type: 'all', tag: '', environment: 'all', verification: 'all', review: 'all',
  sort: 'newest', game: 'all', origin: 'all'
};
const fakeNav = {
  ready: () => true,
  whenReady: async () => true,
  complete: () => false,
  status: () => 'ready',
  state: () => ({ ...navState }),
  applyFilters: patch => { calls.push(['filters', patch]); return patch; },
  find: async (query, options) => { calls.push(['find', query, options]); return [{ id: 'roblox-1', name: 'Blox Fruits autofarm', game: 'Blox Fruits' }]; },
  navigate: section => { calls.push(['navigate', section]); return { section }; },
  loadScript: async id => ({ id, name: 'Test script' }),
  openScript: async id => ({ id, name: 'Test script' })
};
let openedLab = 0;
const fakeDocument = {
  body: { classList: { contains: () => false, remove: () => {} } },
  getElementById: () => null
};
const context = {
  window: { RCCNavigation: fakeNav, openRccLab: () => { openedLab++; } },
  document: fakeDocument,
  history: { replaceState: () => {} },
  location: { pathname: '/index.html', search: '' }
};
vm.runInNewContext(actionsSource, context);
const api = context.window.RCCAIActions;
assert(api && Object.isFrozen(api));
assert.deepEqual(Object.keys(api).sort(), [
  'close_obfuscator', 'get_context', 'navigate', 'open_obfuscator',
  'open_script', 'search_scripts', 'set_filters'
].sort());

const search = await api.search_scripts({ query: 'Blox Fruits autofarm', section: 'games', limit: 5 });
assert.equal(search.count, 1);
assert.equal(search.results[0].id, 'roblox-1');
assert.equal(calls[0][0], 'filters');
assert.equal(calls[1][0], 'find');

assert.throws(() => api.navigate({ section: 'https://evil.example' }), /sección/i);
await assert.rejects(() => api.search_scripts({ query: '   ' }), /Escribe/i);
await assert.rejects(() => api.set_filters({ section: 'https://evil.example' }), /no está disponible/i);

const opened = await api.open_script({ script_id: 'roblox-1' });
assert.equal(opened.id, 'roblox-1');
api.open_obfuscator();
assert.equal(openedLab, 1);

for (const name of Object.keys(api)) assert(apiSource.includes('name: "' + name + '"'), 'Backend tool missing: ' + name);
for (const name of Object.keys(api)) assert.match(apiSource, new RegExp('"' + name + '"'));
assert.match(apiSource, /RCC_AI_GATEWAY_TOKEN/);
assert.match(apiSource, /RCC_AI_GLOBAL_DAILY_LIMIT/);
assert.match(apiSource, /rcc_ai_consume_turn_quota/);
assert.match(apiSource, /AbortSignal\.timeout\(45000\)/);
assert.match(apiSource, /Origen no permitido/);
assert.match(apiSource, /additionalProperties:\s*false/);
assert.doesNotMatch(apiSource, /Puedes insertar en el ofuscador/);

assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
assert.match(migration, /REVOKE ALL ON public\.rcc_ai_usage_daily FROM PUBLIC, anon, authenticated/);
assert.match(migration, /REVOKE ALL ON public\.rcc_ai_turns FROM PUBLIC, anon, authenticated/);
assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.rcc_ai_consume_turn_quota/);
assert.match(migration, /v_turn_requests > 5/);
assert.match(docs, /FCC gateway/);
assert.match(docs, /bearer authentication/i);
assert.match(docs, /The user pastes code manually/);
assert(packageJson.scripts.test.includes('tools/check-rcc-ai.mjs'));
console.log('RCC AI checks passed: page wiring, lab visibility, safe action bridge, tool parity, limits, quota RLS and local obfuscator boundary.');
