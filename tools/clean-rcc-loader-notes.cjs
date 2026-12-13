'use strict';

const { readCatalog, writeCatalog } = require('./catalog-store.cjs');
const { stripRccInjectedLoaderNotes } = require('./rcc-code-cleanup.cjs');

const rows = readCatalog();
let cleanedScripts = 0;
let removedLines = 0;

for (const row of rows) {
  if (row.platform !== 'roblox' || typeof row.code !== 'string') continue;
  const result = stripRccInjectedLoaderNotes(row.code);
  if (!result.changed) continue;
  row.code = result.code;
  cleanedScripts++;
  removedLines += result.removed;
}

if (cleanedScripts) writeCatalog(rows);
console.log(JSON.stringify({
  total: rows.length,
  cleanedScripts,
  removedRccNotes: removedLines,
  catalogRewritten: cleanedScripts > 0
}, null, 2));
