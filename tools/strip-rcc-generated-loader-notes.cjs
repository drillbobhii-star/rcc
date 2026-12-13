'use strict';

// One-time catalog migration. RCC's loader-note cleanup is deliberately narrow:
// it removes only the boilerplate injected by RCC importers, never raw URLs used
// by the script, creator comments, or license notices.
const crypto = require('node:crypto');
const { readCatalog, writeCatalog } = require('./catalog-store.cjs');
const { stripRccGeneratedLoaderNotes } = require('./rcc-loader-notes.cjs');

const normalizedCode = value => String(value ?? '')
  .replace(/\r\n?/g, '\n')
  .trim()
  .replace(/[ \t]+$/gm, '');

function main() {
  const rows = readCatalog();
  let cleaned = 0;
  for (const row of rows) {
    if (typeof row?.code !== 'string') continue;
    const next = stripRccGeneratedLoaderNotes(row.code);
    if (next === row.code) continue;
    row.code = next;
    cleaned++;
    // Keep legacy deduplication hashes aligned when these optional fields exist.
    const hash = crypto.createHash('sha256').update(normalizedCode(next)).digest('hex');
    if (typeof row.code_hash === 'string') row.code_hash = hash;
    if (row.compatibility && typeof row.compatibility.code_hash === 'string') {
      row.compatibility.code_hash = hash;
    }
  }

  if (cleaned) writeCatalog(rows);
  console.log('RCC loader-note cleanup: ' + cleaned + ' scripts cleaned; ' + rows.length + ' catalog records checked.');
  return { cleaned, total: rows.length };
}

if (require.main === module) main();
module.exports = { main };
