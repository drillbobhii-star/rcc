const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const cleanerSource = fs.readFileSync('assets/code-cleaner.js', 'utf8');
const window = {};
vm.runInNewContext(cleanerSource, { window });
assert.equal(typeof window.RCCCodeCleaner?.clean, 'function');

const clean = code => window.RCCCodeCleaner.clean(code);
const scriptBlox = [
  '-- RCC: loader externo no verificado. Lee la ficha y el código original antes de usarlo.',
  '-- Fuente: https://scriptblox.com/script/example-loader',
  'loadstring(game:HttpGet("https://scriptblox.com/raw/example-loader"))()'
].join('\n');
assert.equal(clean(scriptBlox), [
  '-- RCC: loader externo no verificado. Lee la ficha y el código original antes de usarlo.',
  'loadstring(game:HttpGet("https://scriptblox.com/raw/example-loader"))()'
].join('\n'));

const rscripts = [
  '-- RCC: loader externo no verificado. Revisa la evaluación de riesgo y el código original antes de usarlo.',
  '-- Fuente: https://rscripts.net/script/example-script',
  'loadstring(game:HttpGet("https://rscripts.net/raw/example-script.txt"))()'
].join('\n');
assert.equal(clean(rscripts), [
  '-- RCC: loader externo no verificado. Revisa la evaluación de riesgo y el código original antes de usarlo.',
  'loadstring(game:HttpGet("https://rscripts.net/raw/example-script.txt"))()'
].join('\n'));

const robloxScripts = [
  '-- RCC · Publicación externa de RobloxScripts.com; código no alojado ni auditado por RCC.',
  '-- Autor indicado por la fuente: ExampleDev',
  '-- Revisa la publicación original antes de usarla: https://robloxscripts.com/script/example',
  'loadstring(game:HttpGet("https://robloxscripts.com/raw/example"))()'
].join('\n');
assert.equal(clean(robloxScripts), [
  '-- RCC · Publicación externa de RobloxScripts.com; código no alojado ni auditado por RCC.',
  '-- Autor indicado por la fuente: ExampleDev',
  'loadstring(game:HttpGet("https://robloxscripts.com/raw/example"))()'
].join('\n'));

const fiveMSourceLink = [
  '-- RCC · Ficha externa de FiveM; este registro no contiene el código del recurso.',
  '-- Autor/última actividad mostrada por el foro: ExampleDev',
  '-- Abre la publicación original y revisa licencia, dependencias y compatibilidad:',
  '-- https://forum.cfx.re/t/example/123'
].join('\n');
assert.equal(clean(fiveMSourceLink), [
  '-- RCC · Ficha externa de FiveM; este registro no contiene el código del recurso.',
  '-- Autor/última actividad mostrada por el foro: ExampleDev',
  '-- Abre la publicación original y revisa licencia, dependencias y compatibilidad:'
].join('\n'));

const regularCode = [
  '-- Comentario útil del autor: conservar esta explicación.',
  '-- https://example.com/normal-comment-link',
  'local source = "https://example.com/runtime-data"',
  'loadstring(game:HttpGet("https://example.com/raw-script"))()'
].join('\n');
assert.equal(clean(regularCode), regularCode);

const licensedSource = [
  '// RCC source attribution',
  '// Original file: https://github.com/example/repo/blob/main/file.lua',
  '// SPDX-License-Identifier: MIT',
  '// Copyright (c) 2026 Example Author',
  'local endpoint = "https://example.com/runtime-data"'
].join('\n');
assert.equal(clean(licensedSource), [
  '// RCC source attribution',
  '// SPDX-License-Identifier: MIT',
  '// Copyright (c) 2026 Example Author',
  'local endpoint = "https://example.com/runtime-data"'
].join('\n'));

const javascriptAttribution = [
  '// Source: https://greasyfork.org/scripts/example',
  'const endpoint = "https://example.com/api";'
].join('\n');
assert.equal(clean(javascriptAttribution), 'const endpoint = "https://example.com/api";');

const communityImporter = fs.readFileSync('tools/import-community.cjs', 'utf8');
const rscriptsImporter = fs.readFileSync('tools/import-public-games.cjs', 'utf8');
const robloxScriptsImporter = fs.readFileSync('tools/import-robloxscripts.cjs', 'utf8');
const fivemImporter = fs.readFileSync('tools/import-fivem.cjs', 'utf8');
const catalogLoader = fs.readFileSync('assets/catalog-loader.js', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');

for (const importer of [communityImporter, rscriptsImporter, robloxScriptsImporter]) {
  assert(!importer.includes("-- Fuente: ' + source"));
  assert(importer.includes('game:HttpGet('));
}
assert(!robloxScriptsImporter.includes("' + source + '\\n'"));
assert(fivemImporter.includes("const source = SOURCE_BASE + '/t/'"));
assert(catalogLoader.includes('cleanCodeForDisplay'));
assert(catalogLoader.includes('readCachedCode(script)'));
assert(html.includes('assets/code-cleaner.js'));
assert(html.includes('RCCCodeCleaner?.clean'));

console.log('Source URL cleanup passed: only attribution URL lines are removed; other comments, license notices and executable code are preserved.');
