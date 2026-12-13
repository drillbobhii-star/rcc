'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { stripRccInjectedLoaderNotes } = require('./rcc-code-cleanup.cjs');

const scriptBlox = [
  '-- RCC: loader externo no verificado. Lee la ficha y el código original antes de usarlo.',
  '-- Fuente: https://scriptblox.com/script/example',
  'loadstring(game:HttpGet("https://scriptblox.com/raw/example"))()',
  '-- Comentario original del autor.'
].join('\n');
const cleanedScriptBlox = stripRccInjectedLoaderNotes(scriptBlox);
assert.equal(cleanedScriptBlox.changed, true);
assert.equal(cleanedScriptBlox.removed, 2);
assert.equal(
  cleanedScriptBlox.code,
  'loadstring(game:HttpGet("https://scriptblox.com/raw/example"))()\n-- Comentario original del autor.'
);

const robloxScripts = [
  '-- RCC · Publicación externa de RobloxScripts.com; código no alojado ni auditado por RCC.',
  '-- Autor indicado por la fuente: ExampleDev',
  '-- Revisa la publicación original antes de usarla: https://robloxscripts.com/script/example',
  'loadstring(game:HttpGet("https://robloxscripts.com/raw/example"))()',
  '--[=[ Licencia original MIT; conservar. ]=]'
].join('\n');
const cleanedRobloxScripts = stripRccInjectedLoaderNotes(robloxScripts);
assert.equal(cleanedRobloxScripts.removed, 3);
assert.equal(
  cleanedRobloxScripts.code,
  'loadstring(game:HttpGet("https://robloxscripts.com/raw/example"))()\n--[=[ Licencia original MIT; conservar. ]=]'
);

// Source-like comments from an author are not removed unless an RCC loader marker
// proves that the adjacent note bundle was injected by our own importer.
const authorSourceNote = '-- Fuente: https://author.example/reference\nprint("autor")';
const unchanged = stripRccInjectedLoaderNotes(authorSourceNote);
assert.equal(unchanged.changed, false);
assert.equal(unchanged.code, authorSourceNote);

const community = fs.readFileSync('tools/import-community.cjs', 'utf8');
const publicGames = fs.readFileSync('tools/import-public-games.cjs', 'utf8');
const robloxScriptsImporter = fs.readFileSync('tools/import-robloxscripts.cjs', 'utf8');
const bulkImporter = fs.readFileSync('tools/bulk-import.cjs', 'utf8');

for (const source of [community, publicGames, robloxScriptsImporter]) {
  assert.doesNotMatch(source, /code:\s*['"]-- RCC/);
  assert.doesNotMatch(source, /code:\s*['"]-- Fuente:/);
  assert.match(source, /loadstring\(game:HttpGet\(/);
}
assert.match(robloxScriptsImporter, /author,\s*checkedAt:\s*checkedDate/);
assert.match(bulkImporter, /stripRccInjectedLoaderNotes\(extractCode\(code\)\)\.code/);

const cleanup = fs.readFileSync('tools/clean-rcc-loader-notes.cjs', 'utf8');
assert.match(cleanup, /readCatalog\(\)/);
assert.match(cleanup, /writeCatalog\(rows\)/);
assert.match(cleanup, /stripRccInjectedLoaderNotes/);

console.log('RCC loader cleanup checks passed: RCC-only annotations removed, raw loader URLs preserved, author comments and license notes retained, future importers clean.');
