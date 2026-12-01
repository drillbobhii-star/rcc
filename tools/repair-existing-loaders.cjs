// Repair already-catalogued records whose entire code field is a simple HttpGet loader.
// All fetched Lua/Luau is handled as inert text; this tool never evaluates or executes it.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  readCatalog,
  writeCatalog,
  MAX_PART_BYTES
} = require('./catalog-store.cjs');
const {
  parseLoadstringHttpGetLoader,
  prepareImportedCode,
  looksLikeLuaSource,
  normalizedCode
} = require('./bulk-import.cjs');

const MAX_RECORDS = clampInt(process.env.RCC_LOADER_REPAIR_MAX_RECORDS, 1, 10000, 500);
const DELAY_MS = clampInt(process.env.RCC_LOADER_REPAIR_DELAY_MS, 250, 10000, 1200);
const APPLY = process.env.RCC_LOADER_REPAIR_APPLY === '1' || process.argv.includes('--apply');
const DENIED = /\b(keylogger|stealer|credential.?theft|cookie.?steal|token.?steal|password.?steal|phishing|ransomware|malware|backdoor|rat\b|grabber|free.?robux|account.?takeover)\b/i;
const ALLOWED_SOURCE_LABELS = /\b(?:ScriptBlox|RobloxScripts\.com|Rscripts\.net)\b/gi;

function clampInt(value, min, max, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function parseRetryAfter(value) {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.min(seconds * 1000, 30000));
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.min(date - Date.now(), 30000)) : 0;
}

function createSoftRetryFetch(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const sleepImpl = options.sleepImpl || sleep;
  const minIntervalMs = clampInt(options.minIntervalMs, 0, 10000, DELAY_MS);
  const maxRetries = clampInt(options.maxRetries, 0, 5, 3);
  const baseRetryMs = clampInt(options.baseRetryMs, 100, 10000, 1500);
  let nextRequestAt = 0;
  let retries = 0;

  const wrappedFetch = async (url, requestOptions = {}) => {
    const transientStatuses = new Set([408, 425, 429, 500, 502, 503, 504]);

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const waitMs = Math.max(0, nextRequestAt - Date.now());
      if (waitMs > 0) await sleepImpl(waitMs);

      let response;
      try {
        response = await fetchImpl(url, requestOptions);
      } catch (error) {
        nextRequestAt = Date.now() + minIntervalMs;
        if (attempt === maxRetries) throw error;
        retries++;
        await sleepImpl(baseRetryMs * (2 ** attempt));
        continue;
      }

      nextRequestAt = Date.now() + minIntervalMs;
      if (!transientStatuses.has(response.status) || attempt === maxRetries) return response;

      retries++;
      const retryAfterMs = parseRetryAfter(response.headers?.get?.('retry-after'));
      try { await response.body?.cancel?.(); } catch {}
      await sleepImpl(Math.max(retryAfterMs, baseRetryMs * (2 ** attempt)));
    }

    return fetchImpl(url, requestOptions);
  };

  wrappedFetch.getRetryCount = () => retries;
  return wrappedFetch;
}

function stripVisibleSourceReferences(value) {
  if (typeof value !== 'string' || !value) return value;
  return value
    .replace(/https?:\/\/[^\s"'<>]+/gi, '')
    .replace(/\bwww\.[^\s"'<>]+/gi, '')
    .replace(/\b(?:Fuente|Source)\s*:\s*(?:ScriptBlox|RobloxScripts\.com|Rscripts\.net)\s*\.?/gi, '')
    .replace(ALLOWED_SOURCE_LABELS, '')
    .replace(/\b(?:scriptblox\.com|robloxscripts\.com|rscripts\.net)\b/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .trim();
}

function cloneRecord(record) {
  return structuredClone(record);
}

async function repairExistingLoaderRows(rows, options = {}) {
  if (!Array.isArray(rows)) throw new TypeError('El catálogo debe ser un array.');
  const maxRecords = clampInt(options.maxRecords, 1, 10000, MAX_RECORDS);
  const interCandidateDelayMs = clampInt(options.interCandidateDelayMs, 0, 10000, DELAY_MS);
  const sleepImpl = options.sleepImpl || sleep;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const rateLimitedFetch = createSoftRetryFetch({
    fetchImpl,
    sleepImpl,
    minIntervalMs: options.minIntervalMs ?? DELAY_MS,
    maxRetries: options.maxRetries ?? 3,
    baseRetryMs: options.baseRetryMs ?? 1500
  });

  const updatedRows = rows.slice();
  const updatedIds = [];
  const failures = Object.create(null);
  let candidates = 0;
  let resolved = 0;
  let failed = 0;

  for (let index = 0; index < rows.length && candidates < maxRecords; index++) {
    const original = rows[index];
    const loader = parseLoadstringHttpGetLoader(original?.code);

    // Only touch a record whose entire code field is the supported loader form.
    if (!loader || loader.kind !== 'loadstring_httpget') continue;

    candidates++;
    if (candidates > 1 && interCandidateDelayMs > 0) {
      await sleepImpl(interCandidateDelayMs);
    }

    let prepared;
    try {
      prepared = await prepareImportedCode(original.code, 'CatalogRepair', {
        fetchImpl: rateLimitedFetch
      });
    } catch {
      prepared = { ok: false, reason: 'loader_unexpected_error', code: '' };
    }

    const resolvedCode = normalizedCode(prepared?.code || '');
    const nestedLoader = parseLoadstringHttpGetLoader(resolvedCode);

    // Fail closed: an unresolved nested loader, HTML, empty data, oversized payload,
    // or explicit malicious indicator must never replace the existing record.
    if (
      !prepared?.ok ||
      !looksLikeLuaSource(resolvedCode) ||
      nestedLoader ||
      DENIED.test(resolvedCode) ||
      Buffer.byteLength(resolvedCode, 'utf8') > 150000 ||
      resolvedCode.includes(String.fromCharCode(0))
    ) {
      failed++;
      const reason = prepared?.reason
        || (nestedLoader ? 'nested_loader_unresolved' : 'resolved_code_failed_validation');
      failures[reason] = (failures[reason] || 0) + 1;
      continue;
    }

    const next = cloneRecord(original);
    const codeHash = crypto.createHash('sha256').update(resolvedCode).digest('hex');

    next.code = resolvedCode;
    next.code_hash = codeHash;
    next.loader_resolution = {
      kind: 'catalog_loader_repair',
      status: 'resolved',
      resolvedHost: prepared.loaderResolution?.resolvedHost || null,
      redirects: prepared.loaderResolution?.redirects ?? 0,
      originalLoaderHash: prepared.loaderResolution?.originalLoaderHash || null,
      resolvedAt: new Date().toISOString()
    };

    // Refresh only the visible free-text fields which may contain source URLs/labels.
    // IDs, image paths, timestamps, tags, attribution, and all unrelated metadata remain intact.
    for (const key of ['name', 'title', 'description', 'summary', 'short_description', 'subtitle']) {
      if (typeof next[key] === 'string') next[key] = stripVisibleSourceReferences(next[key]);
    }

    if (next.compatibility && typeof next.compatibility === 'object') {
      next.compatibility = { ...next.compatibility, code_hash: codeHash };
    }

    updatedRows[index] = next;
    updatedIds.push(original.id);
    resolved++;
  }

  return {
    rows: updatedRows,
    summary: {
      catalogBefore: rows.length,
      catalogAfter: updatedRows.length,
      candidates,
      resolved,
      failed,
      retryCount: rateLimitedFetch.getRetryCount(),
      updatedIds,
      failures
    }
  };
}

function assertCatalogIdentity(before, after) {
  if (before.length !== after.length) throw new Error('La reparación no puede cambiar el número de registros.');
  for (let index = 0; index < before.length; index++) {
    if (before[index]?.id !== after[index]?.id) {
      throw new Error('La reparación alteró el orden o ID del catálogo en el índice ' + index + '.');
    }
  }
  if (new Set(after.map(row => row.id)).size !== after.length) {
    throw new Error('La reparación generó IDs duplicados.');
  }
}

function atomicWrite(filePath, bytes) {
  const temporary = filePath + '.tmp-' + crypto.randomBytes(6).toString('hex');
  fs.writeFileSync(temporary, bytes);
  fs.renameSync(temporary, filePath);
}

function commitStagedCatalog(stagedRoot, root, beforeRows, expectedRows) {
  const stagedManifestPath = path.join(stagedRoot, 'scripts.json');
  const stagedManifest = JSON.parse(fs.readFileSync(stagedManifestPath, 'utf8'));
  const oldManifestPath = path.join(root, 'scripts.json');
  const oldManifestBytes = fs.readFileSync(oldManifestPath);
  const partPattern = /^part-\d{3,}-[a-f0-9]{16}\.json$/;
  const groups = [
    { parts: stagedManifest.parts, sourceDir: path.join(stagedRoot, 'catalog'), targetDir: path.join(root, 'catalog'), prefix: 'catalog/' },
    { parts: stagedManifest.content_parts || [], sourceDir: path.join(stagedRoot, 'catalog-content'), targetDir: path.join(root, 'catalog-content'), prefix: 'catalog-content/' }
  ];

  // Copy both metadata and lazy-content shards before switching the manifest.
  for (const group of groups) {
    if (!Array.isArray(group.parts)) throw new Error('Lista de particiones staged no válida.');
    fs.mkdirSync(group.targetDir, { recursive: true });
    for (const part of group.parts) {
      if (!part || typeof part.file !== 'string' || !part.file.startsWith(group.prefix)) throw new Error('Ruta de partición staged no válida.');
      const basename = path.basename(part.file);
      if (!partPattern.test(basename) || part.file.slice(group.prefix.length) !== basename) throw new Error('Nombre de partición staged no válido.');
      const source = path.join(group.sourceDir, basename);
      const target = path.join(group.targetDir, basename);
      const temporary = target + '.tmp-' + crypto.randomBytes(6).toString('hex');
      fs.copyFileSync(source, temporary);
      fs.renameSync(temporary, target);
    }
  }

  let verified;
  try {
    atomicWrite(oldManifestPath, fs.readFileSync(stagedManifestPath));
    verified = readCatalog(root);
    assertCatalogIdentity(beforeRows, verified);
    if (verified.length !== expectedRows.length) throw new Error('El catálogo verificado tiene un total inesperado.');
  } catch (error) {
    // Restore the original manifest; old part files are deliberately retained until validation succeeds.
    atomicWrite(oldManifestPath, oldManifestBytes);
    throw error;
  }

  // Cleanup happens only after the replacement manifest and all hashes/counts validate.
  for (const group of groups) {
    const keep = new Set(group.parts.map(part => path.basename(part.file)));
    for (const file of fs.readdirSync(group.targetDir)) {
      if (partPattern.test(file) && !keep.has(file)) {
        try { fs.unlinkSync(path.join(group.targetDir, file)); } catch {}
      }
    }
  }

  const idsFile = path.join(root, 'netlify', 'functions', 'lib', 'catalog-ids.json');
  if (fs.existsSync(path.dirname(idsFile))) {
    try { atomicWrite(idsFile, Buffer.from(JSON.stringify(verified.map(row => row.id)) + '\n')); } catch {}
  }

  return {
    total: verified.length,
    parts: stagedManifest.parts.length,
    contentParts: (stagedManifest.content_parts || []).length,
    maxPartBytes: MAX_PART_BYTES
  };
}

async function runRepair(options = {}) {
  const root = options.root || path.resolve(__dirname, '..');
  const apply = options.apply ?? APPLY;
  const rows = readCatalog(root); // Full integrity verification before any network request.
  const result = await repairExistingLoaderRows(rows, options);
  let writeResult = null;

  if (apply && result.summary.resolved > 0) {
    const stageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rcc-loader-repair-'));
    try {
      const stagedManifest = writeCatalog(result.rows, stageRoot);
      const stagedRows = readCatalog(stageRoot);
      assertCatalogIdentity(rows, stagedRows);
      writeResult = commitStagedCatalog(stageRoot, root, rows, stagedRows);
    } finally {
      fs.rmSync(stageRoot, { recursive: true, force: true });
    }
  }

  return {
    apply,
    summary: result.summary,
    write: writeResult
  };
}

async function main() {
  const result = await runRepair();
  console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  repairExistingLoaderRows,
  runRepair,
  createSoftRetryFetch,
  stripVisibleSourceReferences,
  assertCatalogIdentity
};
