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
assert.equal(
  clean(scriptBlox),
  'loadstring(game:HttpGet("https://scriptblox.com/raw/example-loader"))()'
);

const rscripts = [
  '-- RCC: loader externo no verificado. Revisa la evaluación de riesgo y el código original antes de usarlo.',
  '-- Fuente: https://rscripts.net/script/example-script',
  'loadstring(game:HttpGet("https://rscripts.net/raw/example-script.txt"))()'
].join('\n');
assert.equal(
  clean(rscripts),
  'loadstring(game:HttpGet("https://rscripts.net/raw/example-script.txt"))()'
);

const robloxScripts = [
  '-- RCC · Publicación externa de RobloxScripts.com; código no alojado ni auditado por RCC.',
  '-- Autor indicado por la fuente: ExampleDev',
  '-- Revisa la publicación original antes de usarla: https://robloxscripts.com/script/example',
  'loadstring(game:HttpGet("https://robloxscripts.com/raw/example"))()'
].join('\n');
assert.equal(
  clean(robloxScripts),
  'loadstring(game:HttpGet("https://robloxscripts.com/raw/example"))()'
);

const fiveMPlaceholder = [
  '-- RCC · Ficha externa de FiveM; este registro no contiene el código del recurso.',
  '-- Autor/última actividad mostrada por el foro: ExampleDev',
  '-- Abre la publicación original y revisa licencia, dependencias y compatibilidad:',
  '-- https://forum.cfx.re/t/example/123'
].join('\n');
assert.equal(clean(fiveMPlaceholder), '');

const regularCode = [
  '-- Comentario útil del autor: conservar esta explicación.',
  'local source = "https://example.com/runtime-data"',
  'loadstring(game:HttpGet("https://example.com/raw-script"))()'
].join('\n');
assert.equal(clean(regularCode), regularCode);

const javascriptAttribution = [
  '// Source: https://greasyfork.org/scripts/example',
  'const endpoint = "https://example.com/api";'
].join('\n');
assert.equal(clean(javascriptAttribution), 'const endpoint = "https://example.com/api";');

const communityImporter = fs.readFileSync('tools/import-community.cjs', 'utf8');
const rscriptsImporter = fs.readFileSync('tools/import-public-games.cjs', 'utf8');
const robloxScriptsImporter = fs.readFileSync('tools/import-robloxscripts.cjs', 'utf8');
const catalogLoader = fs.readFileSync('assets/catalog-loader.js', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');

assert.doesNotMatch(communityImporter, /-- Fuente:\\s*' \\+ source/);
assert.doesNotMatch(rscriptsImporter, /-- Fuente:\\s*' \\+ source/);
assert.doesNotMatch(robloxScriptsImporter, /-- Revisa la publicación original antes de usarla:/);
assert.match(communityImporter, /code: 'loadstring\\(game:HttpGet/);
assert.match(rscriptsImporter, /code: 'loadstring\\(game:HttpGet/);
assert.match(robloxScriptsImporter, /code: 'loadstring\\(game:HttpGet/);
assert.match(catalogLoader, /cleanCodeForDisplay/);
assert.match(catalogLoader, /readCachedCode\\(script\\)/);
assert.match(html, /assets\\/code-cleaner\\.js/);
assert.match(html, /RCCCodeCleaner\\?\\.clean/);

console.log('Source-link cleanup passed: generated attribution is hidden, executable raw URLs and normal code comments are preserved.');
