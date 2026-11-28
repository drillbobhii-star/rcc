// Controlled discovery from owner-configured public indexes, feeds, and repository listings.
// This module parses index documents only. Network access and all URL safety checks are
// injected by the importer so discovery cannot bypass its HTTPS/allowlist/redirect/size rules.
const URL_PATTERN = /https?:\\/\\/[^\\s<>"'`]+/gi;
const INDEX_CONTENT_TYPES = new Set([
  '', 'text/plain', 'text/csv', 'text/markdown',
  'application/json', 'text/json',
  'application/rss+xml', 'application/atom+xml',
  'application/xml', 'text/xml'
]);
const MAX_INDEX_ITEMS = 20000;
const MAX_CANDIDATES_PER_INDEX = 2000;

function cleanCandidateUrl(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/\\u0026/gi, '&')
    .trim()
    .replace(/^[("'\[<{]+/, '')
    .replace(/[)"'\]}>.,;]+$/, '');
}

function extractUrlsFromText(value, output, limit = MAX_CANDIDATES_PER_INDEX) {
  const text = String(value || '');
  const matches = text.match(URL_PATTERN) || [];
  for (const match of matches) {
    if (output.length >= limit) break;
    const candidate = cleanCandidateUrl(match);
    if (candidate) output.push(candidate);
  }
}

function collectJsonUrls(document, output, limit = MAX_CANDIDATES_PER_INDEX) {
  const pending = [document];
  let visited = 0;
  while (pending.length && output.length < limit) {
    const value = pending.pop();
    visited++;
    if (visited > MAX_INDEX_ITEMS) {
      return { ok: false, reason: 'index_too_many_items' };
    }
    if (typeof value === 'string') {
      extractUrlsFromText(value, output, limit);
    } else if (Array.isArray(value)) {
      for (const item of value) pending.push(item);
    } else if (value && typeof value === 'object') {
      for (const item of Object.values(value)) pending.push(item);
    }
  }
  return { ok: true, visited, truncated: pending.length > 0 };
}

function parseIndexDocument(text, contentType = '') {
  const body = String(text || '').trim();
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (!body) return { ok: false, reason: 'index_empty' };
  if (mime === 'text/html' || mime === 'application/xhtml+xml' ||
      /^\\s*(?:<!doctype\\s+html|<html\\b|<head\\b|<body\\b)/i.test(body)) {
    return { ok: false, reason: 'index_html' };
  }
  if (!INDEX_CONTENT_TYPES.has(mime)) {
    return { ok: false, reason: 'index_unsupported_content_type' };
  }

  const candidates = [];
  const looksJson = mime === 'application/json' || mime === 'text/json' || /^[\\[{]/.test(body);
  if (looksJson) {
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      if (mime === 'application/json' || mime === 'text/json') {
        return { ok: false, reason: 'index_invalid_json' };
      }
      extractUrlsFromText(body, candidates);
      return { ok: true, candidates, format: 'text' };
    }
    const collected = collectJsonUrls(parsed, candidates);
    if (!collected.ok) return collected;
    return {
      ok: true,
      candidates,
      format: 'json',
      truncated: collected.truncated
    };
  }

  // RSS/Atom/XML and plain text/CSV feeds are parsed as URL tokens only.
  // No markup is rendered, interpreted, or followed as a web page.
  extractUrlsFromText(body, candidates);
  return {
    ok: true,
    candidates,
    format: mime.includes('xml') || mime.includes('rss') || mime.includes('atom') ? 'xml' : 'text'
  };
}

function isDomainRejection(reason) {
  return /not_allowlisted|invalid_url|non_https|blocked_host|redirect_target/i.test(String(reason || ''));
}

async function discoverConfiguredSourceUrls(options = {}) {
  const indexUrls = Array.isArray(options.indexUrls) ? options.indexUrls : [];
  const maxIndexes = Number.isSafeInteger(options.maxIndexes) && options.maxIndexes >= 1
    ? Math.min(options.maxIndexes, 20)
    : 5;
  if (typeof options.fetchIndex !== 'function') {
    throw new TypeError('discoverConfiguredSourceUrls requiere fetchIndex.');
  }

  const result = {
    candidates: [],
    summary: {
      indexesConfigured: indexUrls.length,
      indexesInspected: 0,
      indexesFetched: 0,
      feedDiscoveredUrls: 0,
      indexesRejectedByDomain: 0,
      indexesRejectedByFormat: 0,
      indexRejected: Object.create(null),
      indexesSkippedByCap: Math.max(0, indexUrls.length - maxIndexes),
      indexFormats: Object.create(null)
    }
  };

  for (const indexUrl of indexUrls.slice(0, maxIndexes)) {
    result.summary.indexesInspected++;
    if (typeof options.isAllowedUrl === 'function' && !options.isAllowedUrl(indexUrl)) {
      result.summary.indexesRejectedByDomain++;
      result.summary.indexRejected.index_source_not_allowlisted =
        (result.summary.indexRejected.index_source_not_allowlisted || 0) + 1;
      continue;
    }

    let fetched;
    try {
      fetched = await options.fetchIndex(indexUrl);
    } catch {
      fetched = { ok: false, reason: 'index_request_failed' };
    }
    if (!fetched || fetched.ok !== true) {
      const reason = fetched?.reason || 'index_request_failed';
      result.summary.indexRejected[reason] = (result.summary.indexRejected[reason] || 0) + 1;
      if (isDomainRejection(reason)) result.summary.indexesRejectedByDomain++;
      else result.summary.indexesRejectedByFormat++;
      continue;
    }

    const parsed = parseIndexDocument(fetched.text, fetched.contentType);
    if (!parsed.ok) {
      result.summary.indexRejected[parsed.reason] = (result.summary.indexRejected[parsed.reason] || 0) + 1;
      if (parsed.reason.includes('domain') || parsed.reason.includes('allowlisted')) {
        result.summary.indexesRejectedByDomain++;
      } else {
        result.summary.indexesRejectedByFormat++;
      }
      continue;
    }

    result.summary.indexesFetched++;
    result.summary.indexFormats[parsed.format] = (result.summary.indexFormats[parsed.format] || 0) + 1;
    result.candidates.push(...parsed.candidates);
    result.summary.feedDiscoveredUrls += parsed.candidates.length;
  }

  return result;
}

module.exports = {
  INDEX_CONTENT_TYPES,
  cleanCandidateUrl,
  parseIndexDocument,
  discoverConfiguredSourceUrls
};
