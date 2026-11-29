// Stage-one importer for owner-configured public raw Lua/Luau URLs.
// Strict HTTPS host allowlist; downloads inert text only, never evaluates external code.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { readCatalog, writeCatalog, MAX_PART_BYTES } = require('./catalog-store.cjs');
const {
  makeEntry,
  buildIndex,
  looksLikeLuaSource,
  normalizedCode,
  parseLoadstringHttpGetLoader
} = require('./bulk-import.cjs');
const { discoverConfiguredSourceUrls } = require('./discover-configured-public-sources.cjs');

const MAX_BYTES = 150000;
const MAX_REDIRECTS = 3;
const TRANSIENT_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);
const DEFAULT_MAX_URLS = 2000;
const DEFAULT_TARGET = 2000;
const DEFAULT_DELAY_MS = 1200;
const DENIED = /\b(keylogger|stealer|credential.?theft|cookie.?steal|token.?steal|password.?steal|phishing|ransomware|malware|backdoor|rat\b|grabber|free.?robux|account.?takeover)\b/i;

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function parseList(value) {
  return String(value || '')
    .split(/[\r\n,;]+/)
    .map(item => item.trim())
    .filter(Boolean);
}

function parseAllowedHosts(value) {
  return new Set(parseList(value).map(host => host.toLowerCase().replace(/\.$/, '')));
}

function isPublicHttpsUrl(value, allowedHosts) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return false;
    if (!host || !allowedHosts.has(host)) return false;
    if (net.isIP(host) || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false;
    return true;
  } catch {
    return false;
  }
}

function parseRetryAfter(value) {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.min(seconds * 1000, 30000));
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, Math.min(at - Date.now(), 30000)) : 0;
}

function createPacedFetch(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const sleepImpl = options.sleepImpl || sleep;
  const minimumDelayMs = clampInt(options.minimumDelayMs, 0, 10000, DEFAULT_DELAY_MS);
  const maxRetries = clampInt(options.maxRetries, 0, 5, 3);
  const baseRetryMs = clampInt(options.baseRetryMs, 100, 10000, 1200);
  let nextRequestAt = 0;
  let retries = 0;

  const pacedFetch = async (url, requestOptions = {}) => {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const wait = Math.max(0, nextRequestAt - Date.now());
      if (wait > 0) await sleepImpl(wait);

      let response;
      try {
        response = await fetchImpl(url, requestOptions);
      } catch (error) {
        nextRequestAt = Date.now() + minimumDelayMs;
        if (attempt === maxRetries) throw error;
        retries++;
        await sleepImpl(baseRetryMs * (2 ** attempt));
        continue;
      }

      nextRequestAt = Date.now() + minimumDelayMs;
      if (!TRANSIENT_STATUSES.has(response.status) || attempt === maxRetries) return response;

      retries++;
      const retryAfter = parseRetryAfter(response.headers?.get?.('retry-after'));
      try { await response.body?.cancel?.(); } catch {}
      await sleepImpl(Math.max(retryAfter, baseRetryMs * (2 ** attempt)));
    }

    throw new Error('public_source_request_failed');
  };

  pacedFetch.getRetryCount = () => retries;
  return pacedFetch;
}

async function readLimitedText(response, maxBytes = MAX_BYTES) {
  const contentLength = Number(response.headers?.get?.('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, reason: 'response_too_large' };
  }

  const reader = response.body?.getReader?.();
  let bytes;
  if (!reader) {
    bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maxBytes) return { ok: false, reason: 'response_too_large' };
  } else {
    const chunks = [];
    let total = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      const chunk = Buffer.from(part.value);
      total += chunk.length;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch {}
        return { ok: false, reason: 'response_too_large' };
      }
      chunks.push(chunk);
    }
    bytes = Buffer.concat(chunks, total);
  }

  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { ok: false, reason: 'invalid_utf8' };
  }
}

async function downloadAllowedSource(sourceUrl, options = {}) {
  const allowedHosts = options.allowedHosts instanceof Set ? options.allowedHosts : parseAllowedHosts(options.allowedHosts);
  if (!isPublicHttpsUrl(sourceUrl, allowedHosts)) {
    return { ok: false, reason: 'source_url_not_allowlisted' };
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const maxBytes = Math.min(clampInt(options.maxBytes, 1, MAX_BYTES, MAX_BYTES), MAX_BYTES);
  const maxRedirects = Math.min(clampInt(options.maxRedirects, 0, MAX_REDIRECTS, MAX_REDIRECTS), MAX_REDIRECTS);
  const timeoutMs = clampInt(options.timeoutMs, 1000, 20000, 12000);
  let current = new URL(sourceUrl);

  for (let redirects = 0; redirects <= maxRedirects; redirects++) {
    let response;
    try {
      response = await fetchImpl(current.href, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'RCC-PublicSourceImporter/1.0 (+https://github.com/drillbobhii-star/rcc)',
          Accept: 'text/plain, text/x-lua, text/x-luau, application/x-lua, application/octet-stream;q=0.9'
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch {
      return { ok: false, reason: 'network_error', host: current.hostname };
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers?.get?.('location');
      if (!location) return { ok: false, reason: 'redirect_without_location', host: current.hostname };
      if (redirects === maxRedirects) return { ok: false, reason: 'too_many_redirects', host: current.hostname };
      let next;
      try { next = new URL(location, current); } catch {
        return { ok: false, reason: 'invalid_redirect', host: current.hostname };
      }
      if (!isPublicHttpsUrl(next.href, allowedHosts)) {
        return { ok: false, reason: 'redirect_target_not_allowlisted', host: next.hostname };
      }
      current = next;
      continue;
    }

    if (!response.ok) return { ok: false, reason: 'http_' + response.status, host: current.hostname };

    const contentType = String(response.headers?.get?.('content-type') || '')
      .split(';')[0].trim().toLowerCase();
    if (contentType === 'text/html' || contentType === 'application/xhtml+xml') {
      return { ok: false, reason: 'html_response', host: current.hostname };
    }
    const allowedContentTypes = new Set([
      '', 'text/plain', 'text/x-lua', 'text/x-luau',
      'application/x-lua', 'application/x-luau', 'application/lua',
      'application/octet-stream'
    ]);
    if (!allowedContentTypes.has(contentType)) {
      return { ok: false, reason: contentType === 'application/json' ? 'json_response' : 'unsupported_content_type', host: current.hostname };
    }

    const loaded = await readLimitedText(response, maxBytes);
    if (!loaded.ok) return { ok: false, reason: loaded.reason, host: current.hostname };

    const code = normalizedCode(loaded.text).replace(/^\uFEFF/, '');
    if (!code) return { ok: false, reason: 'empty_response', host: current.hostname };
    if (/^\s*(?:<!doctype\s+html|<html\b|<head\b|<body\b|<\?xml)/i.test(code)) {
      return { ok: false, reason: 'html_payload', host: current.hostname };
    }
    if (/^\s*[\[{]/.test(code)) {
      try { JSON.parse(code); return { ok: false, reason: 'json_payload' }; } catch {}
    }
    if (/^\s*(?:not found|404\b|403\b|forbidden\b|unauthorized\b|error\b|access denied\b|rate limit\b|cloudflare\b)/i.test(code)) {
      return { ok: false, reason: 'error_payload', host: current.hostname };
    }
    if (!looksLikeLuaSource(code)) return { ok: false, reason: 'not_lua_luau', host: current.hostname };
    if (/\bloadstring\s*\(\s*game\s*:\s*HttpGet\s*\(/i.test(code)) {
      return { ok: false, reason: 'nested_loader_not_supported_in_stage_one', host: current.hostname };
    }
    if (parseLoadstringHttpGetLoader(code)) return { ok: false, reason: 'nested_loader_not_supported_in_stage_one', host: current.hostname };
    if (DENIED.test(code)) return { ok: false, reason: 'blocked_code_keyword', host: current.hostname };
    if (code.includes(String.fromCharCode(0))) return { ok: false, reason: 'null_byte', host: current.hostname };

    return {
      ok: true,
      code,
      host: current.hostname,
      redirects
    };
  }

  return { ok: false, reason: 'too_many_redirects' };
}


async function downloadAllowedIndex(indexUrl, options = {}) {
  const allowedHosts = options.allowedHosts instanceof Set ? options.allowedHosts : parseAllowedHosts(options.allowedHosts);
  if (!isPublicHttpsUrl(indexUrl, allowedHosts)) {
    return { ok: false, reason: 'index_source_not_allowlisted' };
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const maxBytes = Math.min(clampInt(options.maxBytes, 1, MAX_BYTES, MAX_BYTES), MAX_BYTES);
  const maxRedirects = Math.min(clampInt(options.maxRedirects, 0, MAX_REDIRECTS, MAX_REDIRECTS), MAX_REDIRECTS);
  const timeoutMs = clampInt(options.timeoutMs, 1000, 20000, 12000);
  const acceptedTypes = new Set([
    '', 'text/plain', 'text/csv', 'text/markdown',
    'application/json', 'text/json',
    'application/rss+xml', 'application/atom+xml',
    'application/xml', 'text/xml'
  ]);
  let current = new URL(indexUrl);

  for (let redirects = 0; redirects <= maxRedirects; redirects++) {
    let response;
    try {
      response = await fetchImpl(current.href, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'RCC-PublicSourceDiscovery/1.0 (+https://github.com/drillbobhii-star/rcc)',
          Accept: 'application/json, application/rss+xml, application/atom+xml, application/xml, text/xml, text/plain, text/csv;q=0.9'
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch {
      return { ok: false, reason: 'index_network_error', host: current.hostname };
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers?.get?.('location');
      if (!location) return { ok: false, reason: 'index_redirect_without_location', host: current.hostname };
      if (redirects === maxRedirects) return { ok: false, reason: 'index_too_many_redirects', host: current.hostname };
      let next;
      try { next = new URL(location, current); } catch {
        return { ok: false, reason: 'index_invalid_redirect', host: current.hostname };
      }
      if (!isPublicHttpsUrl(next.href, allowedHosts)) {
        return { ok: false, reason: 'index_redirect_target_not_allowlisted', host: next.hostname };
      }
      current = next;
      continue;
    }

    if (!response.ok) return { ok: false, reason: 'index_http_' + response.status, host: current.hostname };
    const contentType = String(response.headers?.get?.('content-type') || '')
      .split(';')[0].trim().toLowerCase();
    if (contentType === 'text/html' || contentType === 'application/xhtml+xml') {
      return { ok: false, reason: 'index_html', host: current.hostname };
    }
    if (!acceptedTypes.has(contentType)) {
      return { ok: false, reason: 'index_unsupported_content_type', host: current.hostname };
    }

    const loaded = await readLimitedText(response, maxBytes);
    if (!loaded.ok) return { ok: false, reason: 'index_' + loaded.reason, host: current.hostname };
    const text = loaded.text.replace(/^\uFEFF/, '').trim();
    if (!text) return { ok: false, reason: 'index_empty', host: current.hostname };
    if (/^\s*(?:<!doctype\s+html|<html\b|<head\b|<body\b)/i.test(text)) {
      return { ok: false, reason: 'index_html', host: current.hostname };
    }
    return { ok: true, text, contentType, host: current.hostname, redirects };
  }

  return { ok: false, reason: 'index_too_many_redirects' };
}

function titleFromUrl(value, hash) {
  try {
    const url = new URL(value);
    const name = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() || '');
    const title = name.replace(/\.(?:lua|luau|txt)$/i, '').replace(/[-_]+/g, ' ').trim();
    return (title || 'Public Roblox script ' + hash.slice(0, 8)).slice(0, 160);
  } catch {
    return 'Public Roblox script ' + hash.slice(0, 8);
  }
}

async function importConfiguredPublicSources(options = {}) {
  const rows = options.rows;
  if (!Array.isArray(rows)) throw new TypeError('El catálogo debe ser un array.');
  const configuredUrls = options.urls ?? process.env.RCC_PUBLIC_SOURCE_URLS;
  const configuredIndexUrls = options.indexUrls ?? process.env.RCC_PUBLIC_SOURCE_INDEX_URLS;
  const allowedHosts = options.allowedHosts instanceof Set
    ? options.allowedHosts
    : parseAllowedHosts(options.allowedHosts ?? process.env.RCC_PUBLIC_SOURCE_ALLOWED_HOSTS);
  const indexAllowedHosts = options.indexAllowedHosts instanceof Set
    ? options.indexAllowedHosts
    : parseAllowedHosts(options.indexAllowedHosts ?? process.env.RCC_PUBLIC_SOURCE_INDEX_ALLOWED_HOSTS);
  const urls = parseList(configuredUrls);
  const indexUrls = parseList(configuredIndexUrls);
  const maxUrls = clampInt(options.maxUrls, 1, 2000, DEFAULT_MAX_URLS);
  const maxIndexes = clampInt(options.maxIndexes, 1, 50, 20);
  const target = clampInt(options.target, 1, 2000, DEFAULT_TARGET);
  const delayMs = clampInt(options.delayMs, 0, 10000, DEFAULT_DELAY_MS);
  const apply = options.apply === true;
  const sleepImpl = options.sleepImpl || sleep;

  const index = buildIndex(rows);
  const batch = [];
  const stats = {
    configured: urls.length,
    indexesConfigured: indexUrls.length,
    indexesInspected: 0,
    indexesFetched: 0,
    feedDiscoveredUrls: 0,
    discoveredUrls: 0,
    uniqueDiscoveredUrls: 0,
    inspected: 0,
    downloaded: 0,
    validatedUrls: 0,
    added: 0,
    duplicates: 0,
    rejected: Object.create(null),
    rejectedByDomain: 0,
    rejectedByFormat: 0,
    rejectedOther: 0,
    indexRejectedByDomain: 0,
    indexRejectedByFormat: 0,
    indexRejected: Object.create(null),
    byHost: Object.create(null),
    retryCount: 0
  };
  const configurationWarnings = [];
  if (!urls.length && !indexUrls.length) {
    configurationWarnings.push('Configura RCC_PUBLIC_SOURCE_URLS o RCC_PUBLIC_SOURCE_INDEX_URLS para descubrir fuentes.');
  }
  if (!allowedHosts.size) {
    configurationWarnings.push('RCC_PUBLIC_SOURCE_ALLOWED_HOSTS está vacío; todas las URLs de código serán rechazadas.');
  }
  if (indexUrls.length && !indexAllowedHosts.size) {
    configurationWarnings.push('RCC_PUBLIC_SOURCE_INDEX_ALLOWED_HOSTS está vacío; todos los índices remotos serán rechazados.');
  }

  const pacedFetch = createPacedFetch({
    fetchImpl: options.fetchImpl,
    sleepImpl,
    minimumDelayMs: delayMs,
    maxRetries: options.maxRetries ?? 3,
    baseRetryMs: options.baseRetryMs ?? 1200
  });

  const discovery = await discoverConfiguredSourceUrls({
    indexUrls,
    maxIndexes,
    isAllowedUrl: url => isPublicHttpsUrl(url, indexAllowedHosts),
    fetchIndex: indexUrl => downloadAllowedIndex(indexUrl, {
      allowedHosts: indexAllowedHosts,
      fetchImpl: pacedFetch,
      maxBytes: MAX_BYTES,
      maxRedirects: MAX_REDIRECTS,
      timeoutMs: options.timeoutMs
    })
  });
  stats.indexesInspected = discovery.summary.indexesInspected;
  stats.indexesFetched = discovery.summary.indexesFetched;
  stats.feedDiscoveredUrls = discovery.summary.feedDiscoveredUrls;
  stats.indexRejectedByDomain = discovery.summary.indexesRejectedByDomain;
  stats.indexRejectedByFormat = discovery.summary.indexesRejectedByFormat;
  stats.indexRejected = discovery.summary.indexRejected;

  const allCandidates = urls.map(url => ({ url, discovered: false }))
    .concat(discovery.candidates.map(url => ({ url, discovered: true })));
  stats.discoveredUrls = allCandidates.length;
  const seenCandidates = new Set();
  const uniqueCandidates = [];
  for (const candidate of allCandidates) {
    let key = String(candidate.url).trim();
    try { key = new URL(key).href; } catch {}
    if (seenCandidates.has(key)) continue;
    seenCandidates.add(key);
    uniqueCandidates.push(candidate);
  }
  stats.uniqueDiscoveredUrls = uniqueCandidates.length;
  const cappedUrls = uniqueCandidates.slice(0, maxUrls);

  const formatRejections = new Set([
    'candidate_format_not_supported',
    'response_too_large',
    'invalid_utf8',
    'html_response',
    'html_payload',
    'json_response',
    'json_payload',
    'unsupported_content_type',
    'empty_response',
    'error_payload',
    'not_lua_luau',
    'nested_loader_not_supported_in_stage_one',
    'blocked_code_keyword',
    'null_byte'
  ]);
  const domainRejections = new Set([
    'source_url_not_allowlisted',
    'redirect_target_not_allowlisted',
    'invalid_redirect',
    'too_many_redirects'
  ]);

  for (const candidate of cappedUrls) {
    const sourceUrl = candidate.url;
    if (batch.length >= target) break;
    stats.inspected++;
    let host = 'invalid';
    let parsedUrl = null;
    try {
      parsedUrl = new URL(sourceUrl);
      host = parsedUrl.hostname.toLowerCase();
    } catch {}
    const hostStats = stats.byHost[host] ||= {
      inspected: 0, downloaded: 0, added: 0, duplicates: 0, rejected: 0
    };
    hostStats.inspected++;

    let rejectionReason = null;
    if (!isPublicHttpsUrl(sourceUrl, allowedHosts)) {
      rejectionReason = 'source_url_not_allowlisted';
    } else if (candidate.discovered && (!parsedUrl || !/\.(?:lua|luau|txt)$/i.test(parsedUrl.pathname))) {
      rejectionReason = 'candidate_format_not_supported';
    }

    let downloaded = null;
    if (!rejectionReason) {
      try {
        downloaded = await downloadAllowedSource(sourceUrl, {
          allowedHosts,
          fetchImpl: pacedFetch,
          maxBytes: MAX_BYTES,
          maxRedirects: MAX_REDIRECTS,
          timeoutMs: options.timeoutMs
        });
      } catch {
        downloaded = { ok: false, reason: 'request_failed' };
      }
      if (!downloaded.ok) rejectionReason = downloaded.reason;
    }

    if (rejectionReason) {
      stats.rejected[rejectionReason] = (stats.rejected[rejectionReason] || 0) + 1;
      hostStats.rejected++;
      if (domainRejections.has(rejectionReason) || /not_allowlisted/i.test(rejectionReason)) {
        stats.rejectedByDomain++;
      } else if (formatRejections.has(rejectionReason) || /content_type|html|json|empty|not_lua|utf8|too_large/i.test(rejectionReason)) {
        stats.rejectedByFormat++;
      } else {
        stats.rejectedOther++;
      }
      if (delayMs > 0) await sleepImpl(delayMs);
      continue;
    }

    stats.downloaded++;
    stats.validatedUrls++;
    hostStats.downloaded++;
    const codeHash = crypto.createHash('sha256').update(downloaded.code).digest('hex');
    const sourceId = 'public_source_' + crypto.createHash('sha256').update(sourceUrl).digest('hex').slice(0, 24);
    const title = titleFromUrl(sourceUrl, codeHash);
    const entry = makeEntry({
      id: sourceId,
      title,
      description: 'Código Lua/Luau público desde una fuente configurada y permitida.',
      source: sourceUrl,
      rawUrl: null,
      code: downloaded.code,
      provider: 'PublicSource',
      game: 'Roblox',
      tags: ['Fuente configurada', 'Importación por etapas']
    });

    if (!entry) {
      stats.rejected.entry_validation = (stats.rejected.entry_validation || 0) + 1;
      stats.rejectedOther++;
      hostStats.rejected++;
    } else if (
      index.ids.has(entry.id) ||
      index.hashes.has(codeHash) ||
      index.sources.has(sourceUrl) ||
      batch.some(item => item.id === entry.id || item.code_hash === codeHash || item.source_url === sourceUrl)
    ) {
      stats.duplicates++;
      hostStats.duplicates++;
    } else {
      entry.code_hash = codeHash;
      entry.compatibility.code_hash = codeHash;
      entry.compatibility.sources = [sourceUrl];
      entry.review.source = sourceUrl;
      entry.review.status = 'unverified';
      batch.push(entry);
      stats.added++;
      hostStats.added++;
      // Prevent identical payloads from other URLs in the same batch.
      index.hashes.add(codeHash);
      index.sources.add(sourceUrl);
      index.ids.add(entry.id);
    }

    if (delayMs > 0) await sleepImpl(delayMs);
  }

  stats.retryCount = pacedFetch.getRetryCount();
  const resultRows = rows.concat(batch);
  if (apply && batch.length > 0) {
    writeCatalog(resultRows, options.root);
    const verified = require('./catalog-store.cjs').readCatalog(options.root);
    if (verified.length !== resultRows.length || verified.some((row, index) => row.id !== resultRows[index].id)) {
      throw new Error('La verificación del catálogo tras importar fuentes públicas falló.');
    }
  }

  return {
    apply,
    summary: {
      ...stats,
      catalogBefore: rows.length,
      catalogAfter: resultRows.length,
      urlsSkippedByCap: Math.max(0, uniqueCandidates.length - cappedUrls.length),
      urlsNotInspectedByTarget: Math.max(0, cappedUrls.length - stats.inspected),
      configurationWarnings,
      maxBytesPerSource: MAX_BYTES,
      maxBytesPerIndex: MAX_BYTES,
      maxRedirects: MAX_REDIRECTS,
      maxPartBytes: MAX_PART_BYTES,
      newIds: batch.map(row => row.id),
      partCountAfter: apply && batch.length > 0
        ? JSON.parse(fs.readFileSync(path.join(options.root || path.resolve(__dirname, '..'), 'scripts.json'), 'utf8')).parts.length
        : null
    },
    rows: apply ? resultRows : rows
  };
}

async function main() {
  const root = path.resolve(__dirname, '..');
  const rows = readCatalog(root);
  const maxUrls = clampInt(process.env.RCC_PUBLIC_SOURCE_MAX_URLS, 1, 2000, DEFAULT_MAX_URLS);
  const target = clampInt(process.env.RCC_PUBLIC_SOURCE_TARGET, 1, 2000, DEFAULT_TARGET);
  const delayMs = clampInt(process.env.RCC_PUBLIC_SOURCE_DELAY_MS, 250, 10000, DEFAULT_DELAY_MS);
  const apply = process.env.RCC_PUBLIC_SOURCE_APPLY === '1' || process.argv.includes('--apply');

  const result = await importConfiguredPublicSources({
    root,
    rows,
    apply,
    maxUrls,
    target,
    delayMs
  });
  console.log(JSON.stringify({
    ...result.summary,
    apply: result.apply
  }, null, 2));
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  parseList,
  parseAllowedHosts,
  isPublicHttpsUrl,
  createPacedFetch,
  readLimitedText,
  downloadAllowedSource,
  downloadAllowedIndex,
  importConfiguredPublicSources
};
