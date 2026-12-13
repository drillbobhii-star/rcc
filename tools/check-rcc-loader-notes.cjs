'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { stripRccGeneratedLoaderNotes } = require('./rcc-loader-notes.cjs');
const { rowToEntry } = require('./import-robloxscripts.cjs');

const rawRscripts = [
  '-- RCC: loader externo no verificado. Revisa la evaluación de riesgo y el código original antes de usarlo.',
  '-- Fuente: https://rscripts.net/script/example',
  'loadstring(game:HttpGet("https://rscripts.net/raw/example.txt"))()'
].join('\n');
assert.equal(
  stripRccGeneratedLoaderNotes(rawRscripts),
  'loadstring(game:HttpGet("https://rscripts.net/raw/example.txt"))()'
);

const rawScriptBlox = [
  '-- RCC: loader externo no verificado. Lee la ficha y el código original antes de usarlo.',
  '-- Fuente: https://scriptblox.com/script/example',
  'loadstring(game:HttpGet("https://scriptblox.com/raw/example"))()'
].join('\n');
assert.equal(
  stripRccGeneratedLoaderNotes(rawScriptBlox),
  'loadstring(game:HttpGet("https://scriptblox.com/raw/example"))()'
);

const rawRobloxScripts = [
  '-- RCC · Publicación externa de RobloxScripts.com; código no alojado ni auditado por RCC.',
  '-- Autor indicado por la fuente: ExampleDev',
  '-- Revisa la publicación original antes de usarla: https://robloxscripts.com/script/example',
  'loadstring(game:HttpGet("https://robloxscripts.com/raw/example"))()'
].join('\n');
const expectedRobloxScripts = 'loadstring(game:HttpGet("https://robloxscripts.com/raw/example"))()';
assert.equal(stripRccGeneratedLoaderNotes(rawRobloxScripts), expectedRobloxScripts);
assert.equal(stripRccGeneratedLoaderNotes(expectedRobloxScripts), expectedRobloxScripts, 'Cleanup must be idempotent');

const authorComments = [
  '-- Original author: ExampleDev',
  '-- Source: https://example.com/original',
  'print("hello")'
].join('\n');
assert.equal(stripRccGeneratedLoaderNotes(authorComments), authorComments, 'Creator comments and URLs must remain untouched');

const licenseAttribution = [
  '-- RCC source attribution',
  '-- Copyright (c) 2026 Original Author',
  'print("licensed")'
].join('\n');
assert.equal(stripRccGeneratedLoaderNotes(licenseAttribution), licenseAttribution, 'License attribution must remain untouched');

const windowsCode = rawRscripts.replace(/\n/g, '\r\n');
assert.equal(stripRccGeneratedLoaderNotes(windowsCode), 'loadstring(game:HttpGet("https://rscripts.net/raw/example.txt"))()');

const sample = {
  id: 'roblox-sample-123',
  title: 'Example free Roblox script',
  slug: 'example-free-script',
  description: 'A public example for Roblox developers.',
  accessType: 'free',
  scriptPageUrl: 'https://robloxscripts.com/script/example-free-script',
  rawScriptUrl: 'https://robloxscripts.com/raw/example-free-script',
  game: { name: 'Blox Fruits', placeId: '2753915549' },
  author: { username: 'ExampleDev', verified: true },
  tags: ['farming']
};
const entry = rowToEntry(sample, '2026-12-13T12:00:00Z');
assert(entry);
assert.equal(
  entry.code,
  'loadstring(game:HttpGet("https://robloxscripts.com/raw/example-free-script"))()'
);
assert(!entry.code.includes('-- Fuente:'));
assert(!entry.code.includes('Autor indicado por la fuente'));

for (const path of ['import-community.cjs', 'import-public-games.cjs', 'import-robloxscripts.cjs']) {
  const source = fs.readFileSync(require('node:path').join(__dirname, path), 'utf8');
  assert(!source.includes('-- RCC: loader externo no verificado'), path + ' must not inject RCC loader notes');
  assert(!source.includes('-- Fuente: '), path + ' must not inject source URLs as code comments');
}
console.log('RCC generated loader-note cleanup tests passed.');
