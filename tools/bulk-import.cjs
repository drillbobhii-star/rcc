// RCC bulk catalog importer.
// Imports public metadata from supported APIs and optional allowlisted HTML sources.
// Third-party code is never executed. Raw-code ingestion is opt-in and risk-filtered.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { readCatalog, writeCatalog, MAX_PART_BYTES } = require('./catalog-store.cjs');
const { stripRccInjectedLoaderNotes } = require('./rcc-code-cleanup.cjs');

const USER_AGENT = 'RCC-Catalog-BulkImporter/1.0 (+https://github.com/drillbobhii-star/rcc)';
const PAGE_SIZE = 20;
const MAX_PAGES = clampInt(process.env.RCC_BULK_MAX_PAGES, 1, 200, 200);
// A target of zero means: continue through all available provider pages, within job limits.
const TARGET = parseTarget(process.env.RCC_BULK_TARGET, 3000);
const TARGET_LIMIT = TARGET === 0 ? Number.POSITIVE_INFINITY : TARGET;
const INCLUDE_CODE = process.env.RCC_BULK_IMPORT_INCLUDE_CODE === '1';
const DRY_RUN = process.argv.includes('--dry-run');
const WAIT_MS = clampInt(process.env.RCC_BULK_DELAY_MS, 250, 10000, 900);
const DENIED = /\b(keylogger|stealer|credential.?theft|cookie.?steal|token.?steal|password.?steal|phishing|ransomware|malware|backdoor|rat\b|grabber|free.?robux|account.?takeover)\b/i;
const EXECUTOR_API_PATTERNS = [
  ['getgenv', /\bgetgenv\b/i],
  ['syn.request', /\bsyn\.request\b/i],
  ['http_request', /\bhttp_request\b/i],
  ['hookmetamethod', /\bhookmetamethod\b/i],
  ['getrawmetatable', /\bgetrawmetatable\b/i],
  ['identifyexecutor', /\bidentifyexecutor\b/i],
  ['queue_on_teleport', /\bqueue_on_teleport\b/i],
  ['setclipboard', /\bsetclipboard\b/i],
  ['writefile', /\bwritefile\b/i],
  ['readfile', /\breadfile\b/i],
  ['delfile', /\bdelfile\b/i],
  ['makefolder', /\bmakefolder\b/i],
  ['loadstring', /\bloadstring\b/i],
  ['game:HttpGet', /game\s*:\s*HttpGet/i],
  ['request({Url})', /request\s*\(\s*\{\s*Url/i]
];
const MAX_LOADER_BYTES = 150000;
const MAX_LOADER_REDIRECTS = 3;
const LOADER_ALLOWED_HOSTS = new Set([
  'robloxscripts.com', 'www.robloxscripts.com',
  'scriptblox.com', 'www.scriptblox.com',
  'rscripts.net', 'www.rscripts.net'
]);
const LOADSTRING_HTTPGET_PATTERN = /^\s*loadstring\s*\(\s*game\s*:\s*HttpGet\s*\(\s*(["'])([^"'\\\s]+)\1\s*\)\s*\)\s*\(\s*\)\s*;?\s*$/i;
const SOURCES = {
  scriptblox: 'https://scriptblox.com',
  robloxscripts: 'https://robloxscripts.com',
  rscripts: 'https://api.rscripts.net'
};
const WEB_SOURCE_HOSTS = new Set([
  'wearedevs.net', 'www.wearedevs.net',
  'rscripts.info', 'www.rscripts.info',
  'pastebin.com', 'www.pastebin.com',
  'robloxscripts.com', 'www.robloxscripts.com',
  'scriptblox.com', 'www.scriptblox.com',
  'rscripts.net', 'www.rscripts.net',
  'github.com', 'raw.githubusercontent.com', 'create.roblox.com'
]);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const SOURCE_METRICS = Object.create(null);
function metricsFor(provider) {
  return SOURCE_METRICS[provider] ||= {
    listings: 0, codeFound: 0, missingCode: 0, rejected: 0,
    added: 0, duplicateCandidates: 0, imagesDownloaded: 0,
    imagesUnavailable: 0, rawFetchErrors: 0, detailFetchErrors: 0,
    rejectionReasons: Object.create(null),
    loadersDetected: 0,
    loadersResolved: 0,
    loaderResolutionFailures: 0
  };
}
function recordRejection(provider, reason) {
  const counts = metricsFor(provider || 'unknown').rejectionReasons;
  counts[reason] = (counts[reason] || 0) + 1;
}
function detectExecutorApis(value) {
  const code = String(value ?? '');
  return EXECUTOR_API_PATTERNS.filter(([, pattern]) => pattern.test(code)).map(([name]) => name);
}
function clampInt(value, min, max, fallback) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
}
function parseTarget(value, fallback = 0) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 && n <= 10000 ? n : fallback;
}
function clean(value, max = 260) {
  return String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function visibleCopy(value, max = 260) {
  return clean(
    String(value ?? '')
      .replace(/https?:\/\/[^\s"'<>]+/gi, '')
      .replace(/\bwww\.[^\s"'<>]+/gi, ''),
    max
  );
}
function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}
function normalizedCode(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').trim().replace(/[ \t]+$/gm, '');
}

// APIs may return code directly or wrap it in objects/JSON responses.
// Never treat a page URL, an error message, or an HTML document as source code.
function extractCode(value, depth = 0) {
  if (depth > 5 || value == null) return '';
  if (typeof value === 'string') {
    const text = normalizedCode(value);
    if (!text || /^<!doctype html|^<html\b/i.test(text)) return '';
    if (/^(?:\{|\[)/.test(text)) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') return extractCode(parsed, depth + 1);
      } catch {}
    }
    if (/^(not found|unauthorized|forbidden|error\b|rate limit)/i.test(text)) return '';
    return text;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = extractCode(item, depth + 1);
      if (found) return found;
    }
    return '';
  }
  if (typeof value === 'object') {
    const keys = ['script', 'code', 'rawScript', 'raw_script', 'scriptCode', 'script_code', 'scriptContent', 'script_content', 'content', 'source'];
    for (const key of keys) {
      if (value[key] != null) {
        const found = extractCode(value[key], depth + 1);
        if (found) return found;
      }
    }
    for (const key of ['data', 'result', 'scriptData', 'script_data']) {
      if (value[key] != null) {
        const found = extractCode(value[key], depth + 1);
        if (found) return found;
      }
    }
  }
  return '';
}
async function fetchRawCode(url, provider = 'unknown') {
  if (!INCLUDE_CODE || !url) return '';
  try {
    const code = extractCode(await fetchText(url));
    if (!code) console.warn('[' + provider + '] Respuesta raw sin código reconocible: ' + providerName(url));
    return code;
  } catch (error) {
    metricsFor(provider).rawFetchErrors++;
    console.warn('[' + provider + '] Error descargando raw (' + providerName(url) + '): ' + error.message);
    return '';
  }
}
function looksLikeCode(value) {
  const text = normalizedCode(value);
  if (text.length < 8 || /^https?:\/\//i.test(text)) return false;
  return /(?:\b(local|function|return|if|then|elseif|else|end|for|while|repeat|until|do|game|workspace|script|Instance|Vector3|CFrame|task|print|warn|require|pairs|ipairs|tonumber|tostring)\b|[=(){}])/i.test(text);
}
function safeUrl(value, hosts, pathPrefix) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !hosts.includes(url.hostname.toLowerCase()) || url.username || url.password || url.hash) return null;
    if (pathPrefix && !url.pathname.startsWith(pathPrefix)) return null;
    return url.href;
  } catch { return null; }
}
function safeRobloxTitle(title, description = '') {
  const text = title + ' ' + description;
  return Boolean(title) && !DENIED.test(text);
}
async function fetchResponse(url, options = {}) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: { 'User-Agent': USER_AGENT, Accept: options.accept || 'application/json,text/html;q=0.9,*/*;q=0.8', ...options.headers },
        signal: AbortSignal.timeout(20000)
      });
      if (response.ok) return response;
      const error = new Error('HTTP ' + response.status + ' en ' + new URL(url).hostname);
      error.status = response.status;
      if (![408, 425, 429, 500, 502, 503, 504].includes(response.status)) throw error;
      const retryAfter = Number(response.headers.get('retry-after'));
      await sleep(retryAfter > 0 ? Math.min(retryAfter * 1000, 30000) : 700 * (attempt + 1));
      lastError = error;
    } catch (error) {
      lastError = error;
      if (error.status && ![408, 425, 429, 500, 502, 503, 504].includes(error.status)) throw error;
      if (attempt < 3) await sleep(500 * (attempt + 1));
    }
  }
  throw lastError || new Error('No se pudo completar la solicitud.');
}
async function fetchJson(url, headers = {}) {
  const response = await fetchResponse(url, { headers, accept: 'application/json' });
  return response.json();
}
async function fetchText(url) {
  const response = await fetchResponse(url, { accept: 'text/plain,text/html;q=0.9,*/*;q=0.8' });
  return response.text();
}

async function readResponseTextLimited(response, maxBytes = MAX_LOADER_BYTES) {
  const declaredBytes = Number(response.headers?.get?.('content-length') || 0);
  if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
    const error = new Error('loader_response_too_large');
    error.code = 'loader_response_too_large';
    throw error;
  }

  const reader = response.body?.getReader?.();
  let bytes;
  if (!reader) {
    bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maxBytes) {
      const error = new Error('loader_response_too_large');
      error.code = 'loader_response_too_large';
      throw error;
    }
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
        const error = new Error('loader_response_too_large');
        error.code = 'loader_response_too_large';
        throw error;
      }
      chunks.push(chunk);
    }
    bytes = Buffer.concat(chunks, total);
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    const error = new Error('loader_invalid_utf8');
    error.code = 'loader_invalid_utf8';
    throw error;
  }
}

function parseLoadstringHttpGetLoader(value) {
  const source = normalizedCode(value);
  const match = source.match(LOADSTRING_HTTPGET_PATTERN);
  if (match) return { kind: 'loadstring_httpget', url: match[2], original: source };
  if (/\bloadstring\s*\(\s*game\s*:\s*HttpGet\s*\(/i.test(source)) {
    return { kind: 'malformed', original: source };
  }
  return null;
}

function isAllowedLoaderUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && !url.username
      && !url.password
      && !url.hash
      && !url.port
      && LOADER_ALLOWED_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function looksLikeLuaSource(value) {
  const source = normalizedCode(value).replace(/^\uFEFF/, '');
  if (Buffer.byteLength(source, 'utf8') < 8 || Buffer.byteLength(source, 'utf8') > MAX_LOADER_BYTES) return false;
  if (/^\s*(?:<!doctype\s+html|<html\b|<head\b|<body\b|<\?xml|<div\b)/i.test(source)) return false;
  if (/^\s*(?:not found|404\b|403\b|forbidden\b|unauthorized\b|error\b|access denied\b|rate limit\b|cloudflare\b)/i.test(source)) return false;
  if (/^\s*[\[{]/.test(source)) {
    try { JSON.parse(source); return false; } catch {}
  }

  const luaSignal = /\b(?:local|function|return|if|then|elseif|else|end|for|while|repeat|until|do|break|continue|game|workspace|script|Instance|Vector[234]|CFrame|UDim2|Color3|Enum|task|print|warn|require|pairs|ipairs|tonumber|tostring|getgenv|loadstring|syn|http_request|request)\b/i;
  return luaSignal.test(source) && (/[=(){}]/.test(source) || /\breturn\b/i.test(source));
}

async function resolveLoaderHttpGet(loaderSource, options = {}) {
  const loader = parseLoadstringHttpGetLoader(loaderSource);
  if (!loader) return { status: 'not-loader', code: normalizedCode(loaderSource) };
  if (loader.kind === 'malformed') return { status: 'rejected', reason: 'malformed_loader' };

  let current;
  try { current = new URL(loader.url); } catch {
    return { status: 'rejected', reason: 'invalid_loader_url' };
  }
  if (!isAllowedLoaderUrl(current.href)) {
    return { status: 'rejected', reason: 'loader_domain_not_allowed' };
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const maxBytes = Number.isSafeInteger(options.maxBytes) && options.maxBytes > 0
    ? Math.min(options.maxBytes, MAX_LOADER_BYTES)
    : MAX_LOADER_BYTES;
  const maxRedirects = Number.isSafeInteger(options.maxRedirects) && options.maxRedirects >= 0
    ? Math.min(options.maxRedirects, MAX_LOADER_REDIRECTS)
    : MAX_LOADER_REDIRECTS;
  const timeoutMs = Number.isSafeInteger(options.timeoutMs) && options.timeoutMs > 0
    ? Math.min(options.timeoutMs, 20000)
    : 12000;

  for (let redirects = 0; redirects <= maxRedirects; redirects++) {
    let response;
    try {
      response = await fetchImpl(current.href, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/plain, text/x-lua, text/x-luau, application/x-lua, application/octet-stream;q=0.9'
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch {
      return { status: 'rejected', reason: 'loader_network_error', host: current.hostname };
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers?.get?.('location');
      if (!location) return { status: 'rejected', reason: 'loader_redirect_without_location', host: current.hostname };
      if (redirects === maxRedirects) return { status: 'rejected', reason: 'loader_too_many_redirects', host: current.hostname };
      let next;
      try { next = new URL(location, current); } catch {
        return { status: 'rejected', reason: 'loader_invalid_redirect', host: current.hostname };
      }
      if (!isAllowedLoaderUrl(next.href)) {
        return { status: 'rejected', reason: 'loader_redirect_domain_not_allowed', host: next.hostname };
      }
      current = next;
      continue;
    }

    if (!response.ok) return { status: 'rejected', reason: 'loader_http_' + response.status, host: current.hostname };

    const contentType = String(response.headers?.get?.('content-type') || '')
      .split(';')[0].trim().toLowerCase();
    if (contentType && ![
      'text/plain', 'text/x-lua', 'text/x-luau',
      'application/x-lua', 'application/x-luau',
      'application/lua', 'application/octet-stream'
    ].includes(contentType)) {
      return { status: 'rejected', reason: contentType === 'text/html' ? 'loader_html_response' : 'loader_unsupported_content_type', host: current.hostname };
    }

    let code;
    try {
      code = normalizedCode(await readResponseTextLimited(response, maxBytes)).replace(/^\uFEFF/, '');
    } catch (error) {
      return { status: 'rejected', reason: error.code || 'loader_read_error', host: current.hostname };
    }

    if (!looksLikeLuaSource(code)) {
      return { status: 'rejected', reason: code ? 'loader_response_not_lua' : 'loader_empty_response', host: current.hostname };
    }

    return {
      status: 'resolved',
      code,
      host: current.hostname,
      redirects,
      resolvedUrl: current.href,
      originalLoaderHash: sha256(loader.original)
    };
  }

  return { status: 'rejected', reason: 'loader_too_many_redirects' };
}

async function prepareImportedCode(value, provider, options = {}) {
  const source = normalizedCode(value);
  const loader = parseLoadstringHttpGetLoader(source);
  if (!loader) {
    return { ok: true, code: extractCode(value), loaderResolution: null };
  }

  const metrics = metricsFor(provider);
  metrics.loadersDetected++;
  const resolved = await resolveLoaderHttpGet(source, options);
  if (resolved.status !== 'resolved') {
    metrics.loaderResolutionFailures++;
    recordRejection(provider, resolved.reason || 'loader_resolution_failed');
    return { ok: false, code: '', reason: resolved.reason || 'loader_resolution_failed' };
  }

  metrics.loadersResolved++;
  return {
    ok: true,
    code: resolved.code,
    loaderResolution: {
      kind: 'loadstring_game_httpget',
      status: 'resolved',
      resolvedHost: resolved.host,
      redirects: resolved.redirects,
      originalLoaderHash: resolved.originalLoaderHash
    }
  };
}

function extractImageUrl(...values) {
  const keys = ['imageUrl', 'image_url', 'thumbnailUrl', 'thumbnail_url', 'thumbnail', 'image', 'coverImage', 'cover', 'icon'];
  const visit = (value, depth = 0) => {
    if (depth > 4 || value == null) return '';
    if (typeof value === 'string') return value.startsWith('https://') ? value : '';
    if (Array.isArray(value)) { for (const item of value) { const found = visit(item, depth + 1); if (found) return found; } return ''; }
    if (typeof value !== 'object') return '';
    for (const key of keys) { const found = visit(value[key], depth + 1); if (found) return found; }
    for (const key of ['game', 'media', 'assets', 'data', 'result']) { const found = visit(value[key], depth + 1); if (found) return found; }
    return '';
  };
  for (const value of values) { const found = visit(value); if (found) return found; }
  return '';
}
function allowedImageHost(host, provider) {
  const domains = {
    ScriptBlox: ['scriptblox.com', 'rbxcdn.com', 'roblox.com'],
    'RobloxScripts.com': ['robloxscripts.com', 'rbxcdn.com', 'roblox.com'],
    'Rscripts.net': ['rscripts.net', 'rbxcdn.com', 'roblox.com']
  }[provider] || [];
  return domains.some(domain => host === domain || host.endsWith('.' + domain));
}
async function downloadThumbnail(value, provider, id) {
  let current;
  try { current = new URL(value); } catch { return ''; }
  for (let redirect = 0; redirect <= 3; redirect++) {
    if (current.protocol !== 'https:' || current.username || current.password || !allowedImageHost(current.hostname.toLowerCase(), provider)) return '';
    let response;
    try {
      response = await fetch(current, {
        redirect: 'manual',
        headers: { 'User-Agent': USER_AGENT, Accept: 'image/png,image/jpeg,image/webp,image/gif' },
        signal: AbortSignal.timeout(15000)
      });
    } catch { return ''; }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location || redirect === 3) return '';
      try { current = new URL(location, current); } catch { return ''; }
      continue;
    }
    if (!response.ok) return '';
    const type = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const extensions = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
    const extension = extensions[type];
    const declaredSize = Number(response.headers.get('content-length') || 0);
    if (!extension || (declaredSize && declaredSize > 2 * 1024 * 1024)) return '';
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 2 * 1024 * 1024) return '';
    const signatures = {
      png: bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
      jpg: bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
      webp: bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP',
      gif: bytes.subarray(0, 3).toString() === 'GIF'
    };
    if (!signatures[extension]) return '';
    const digest = sha256(provider + ':' + id);
    const directory = path.join(__dirname, '..', 'assets', 'script-thumbnails');
    fs.mkdirSync(directory, { recursive: true });
    const filename = digest + '.' + extension;
    fs.writeFileSync(path.join(directory, filename), bytes);
    return '/assets/script-thumbnails/' + filename;
  }
  return '';
}
function makeEntry({ id, title, description, source, rawUrl, code, provider, game, author, tags, risk, loaderResolution }) {
  // External metadata is user-facing copy; never print source URLs in titles or descriptions.
  title = visibleCopy(title, 180);
  description = visibleCopy(description, 500);

  if (!id) { recordRejection(provider, 'missing_id'); return null; }

  let sourceHost = '';
  try { sourceHost = new URL(source).hostname; } catch {
    recordRejection(provider, 'invalid_source_url');
    return null;
  }
  source = safeUrl(source, [sourceHost]);
  if (!source) { recordRejection(provider, 'invalid_source_url'); return null; }

  if (!title) { recordRejection(provider, 'missing_title'); return null; }
  if (DENIED.test(title + ' ' + description)) {
    recordRejection(provider, 'blocked_metadata_keyword');
    return null;
  }

  const raw = rawUrl ? safeUrl(rawUrl, [new URL(source).hostname]) : null;
  const checkedAt = new Date().toISOString();
  const body = stripRccInjectedLoaderNotes(extractCode(code)).code;
  // A listing/source URL is not a usable script. Reject it before creating any catalog row.
  if (!INCLUDE_CODE) { recordRejection(provider, 'code_import_disabled'); return null; }
  if (!looksLikeCode(body)) { recordRejection(provider, 'code_not_recognizable'); return null; }

  // Keep hard blocks for explicit scam/malware indicators. Executor APIs are recorded as
  // review flags instead of being treated as proof of malware; RCC never executes this code.
  if (DENIED.test(body)) { recordRejection(provider, 'blocked_code_keyword'); return null; }
  if (body.length > 150000) { recordRejection(provider, 'code_over_150kb'); return null; }
  if (body.includes(String.fromCharCode(0))) { recordRejection(provider, 'code_contains_null_byte'); return null; }

  const executorApis = detectExecutorApis(body);
  const codeHash = sha256(body);
  const acceptedCode = body;
  const safeTags = [...new Set([
    'RCC', 'Roblox', 'Luau', provider,
    ...(executorApis.length ? ['Executor API', 'Revisión manual'] : []),
    ...((tags || []).map(x => visibleCopy(x, 36)).filter(Boolean))
  ])].slice(0, 14);
  return {
    id: 'bulk_' + provider.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + sha256(String(id)).slice(0, 18),
    name: title,
    description: (description || 'Publicación externa de Roblox.') + ' Fuente: ' + provider + '. Código no ejecutado por RCC; verifica permisos, dependencias y compatibilidad.' +
      (executorApis.length ? ' APIs de executor/red detectadas: ' + executorApis.join(', ') + '. Revisión manual obligatoria antes de ejecutarlo.' : ''),
    level: 'external',
    device: 'unknown',
    platform: 'roblox',
    type: 'source',
    source_only: false,
    source_url: source,
    code_hash: codeHash,
    ...(loaderResolution ? { loader_resolution: loaderResolution } : {}),
    executors: ['Roblox Studio / entorno externo sin verificar'],
    tags: safeTags,
    version: 'Fuente externa',
    created_at: checkedAt,
    code: acceptedCode,
    game: visibleCopy(game || 'Roblox', 120),
    game_id: '0',
    catalog_section: 'games',
    review: {
      provider,
      source,
      checkedAt: checkedAt.slice(0, 10),
      status: 'unverified',
      riskAssessment: executorApis.length
        ? 'Código no ejecutado por RCC. APIs de executor/red detectadas: ' + executorApis.join(', ') + '. Revisión manual obligatoria antes de ejecutarlo.'
        : 'Código importado sin ejecutar; requiere revisión de permisos y compatibilidad.',
      riskFlags: executorApis,
      author: visibleCopy(author || 'No indicado', 80)
    },
    compatibility: {
      environment: 'external',
      runtime: 'Roblox / Luau',
      verification: 'source-linked',
      executor_status: 'unverified',
      mobile_status: 'Sin comprobar',
      test_details: 'Metadatos consultados; RCC no ejecutó el contenido.',
      sources: [...new Set([source, ...(raw ? [raw] : [])])],
      code_hash: codeHash,
      checked_at: checkedAt.slice(0, 10),
      risk
    }
  };
}
function scriptBloxRows(payload) {
  const rows = payload?.result?.scripts || payload?.result?.data || payload?.scripts || [];
  return Array.isArray(rows) ? rows : [];
}
async function importScriptBlox(existing) {
  const added = [];
  const stats = metricsFor('ScriptBlox');
  for (let page = 1; page <= MAX_PAGES && added.length < TARGET_LIMIT; page++) {
    const url = new URL('/api/script/fetch', SOURCES.scriptblox);
    url.search = new URLSearchParams({ page: String(page), max: String(PAGE_SIZE), mode: 'free', patched: '0' }).toString();
    const payload = await fetchJson(url);
    const rows = scriptBloxRows(payload);
    stats.listings += rows.length;
    if (!rows.length) {
      console.log('[ScriptBlox] Página ' + page + ': 0 filas; claves raíz=' + Object.keys(payload || {}).join(', '));
      break;
    }
    let pageCode = 0, pageMissing = 0, pageRejected = 0, pageAdded = 0;
    for (const row of rows) {
      if (added.length >= TARGET_LIMIT) break;
      const slug = String(row.slug || row._id || row.id || '');
      if (!slug) {
        stats.rejected++; pageRejected++;
        recordRejection('ScriptBlox', 'missing_listing_id');
        continue;
      }
      const detailUrl = new URL('/api/script/' + encodeURIComponent(slug), SOURCES.scriptblox).href;
      const rawUrl = new URL('/api/script/raw/' + encodeURIComponent(slug), SOURCES.scriptblox).href;
      let detail = row;
      let code = extractCode(row);
      try {
        const detailPayload = await fetchJson(detailUrl);
        detail = detailPayload?.script || detailPayload?.result || detailPayload?.data || detailPayload || row;
        if (!code) code = extractCode(detail);
      } catch (error) {
        stats.detailFetchErrors++;
        console.warn('[ScriptBlox] Error en detalle ' + slug + ': ' + error.message);
      }
      if (!code) code = await fetchRawCode(rawUrl, 'ScriptBlox');
      const prepared = await prepareImportedCode(code, 'ScriptBlox');
      if (!prepared.ok) {
        stats.rejected++; pageRejected++; stats.missingCode++; pageMissing++;
        continue;
      }
      code = prepared.code;
      if (looksLikeCode(code)) { stats.codeFound++; pageCode++; }
      else { stats.missingCode++; pageMissing++; }
      const source = new URL('/script/' + encodeURIComponent(slug), SOURCES.scriptblox).href;
      const entry = makeEntry({
        id: slug, title: detail.title || row.title, description: detail.features || detail.description || row.description,
        source, rawUrl, code, provider: 'ScriptBlox', game: detail.game?.name || row.game?.name,
        author: detail.owner?.username || detail.creator?.username || row.owner?.username,
        tags: detail.tags || row.tags, loaderResolution: prepared.loaderResolution
      });
      if (!entry) { stats.rejected++; pageRejected++; continue; }
      entry.image = await downloadThumbnail(extractImageUrl(detail, row), 'ScriptBlox', slug);
      if (entry.image) stats.imagesDownloaded++; else stats.imagesUnavailable++;
      if (!isDuplicate(entry, existing, added)) { added.push(entry); stats.added++; pageAdded++; }
      else stats.duplicateCandidates++;
    }
    console.log('[ScriptBlox] Página ' + page + ': filas=' + rows.length + ', con código=' + pageCode + ', sin código=' + pageMissing + ', rechazadas=' + pageRejected + ', nuevas=' + pageAdded + '.');
    if (rows.length < PAGE_SIZE) break;
    await sleep(WAIT_MS);
  }
  return added;
}
async function importRobloxScripts(existing) {
  const added = [];
  const stats = metricsFor('RobloxScripts.com');
  for (let page = 1; page <= MAX_PAGES && added.length < TARGET_LIMIT; page++) {
    const url = new URL('/api/v1/scripts', SOURCES.robloxscripts);
    url.search = new URLSearchParams({ access: 'free', sort: 'newest', page: String(page), limit: '50' }).toString();
    const payload = await fetchJson(url);
    if (!Array.isArray(payload?.data)) {
      console.warn('[RobloxScripts.com] Respuesta inesperada; claves raíz=' + Object.keys(payload || {}).join(', '));
      break;
    }
    stats.listings += payload.data.length;
    if (!String(payload.meta?.attribution || '').toLowerCase().includes('robloxscripts.com')) throw new Error('RobloxScripts: falta la atribución oficial.');
    let pageCode = 0, pageMissing = 0, pageRejected = 0, pageAdded = 0;
    for (const row of payload.data) {
      if (added.length >= TARGET_LIMIT) break;
      const source = safeUrl(row.scriptPageUrl, ['robloxscripts.com', 'www.robloxscripts.com']);
      const rawUrl = safeUrl(row.rawScriptUrl, ['robloxscripts.com', 'www.robloxscripts.com']);
      if (!source || !rawUrl) {
        stats.rejected++; pageRejected++;
        recordRejection('RobloxScripts.com', 'invalid_listing_source_or_raw_url');
        continue;
      }
      let code = extractCode(row);
      if (!code) code = await fetchRawCode(rawUrl, 'RobloxScripts.com');
      const prepared = await prepareImportedCode(code, 'RobloxScripts.com');
      if (!prepared.ok) {
        stats.rejected++; pageRejected++; stats.missingCode++; pageMissing++;
        continue;
      }
      code = prepared.code;
      if (looksLikeCode(code)) { stats.codeFound++; pageCode++; }
      else { stats.missingCode++; pageMissing++; }
      const entry = makeEntry({
        id: row.id, title: row.title, description: row.description,
        source, rawUrl, code, provider: 'RobloxScripts.com',
        game: row.game?.name || (row.isUniversal ? 'Universal' : 'Roblox'),
        author: row.author?.username, tags: row.tags,
        loaderResolution: prepared.loaderResolution
      });
      if (!entry) { stats.rejected++; pageRejected++; continue; }
      entry.image = await downloadThumbnail(extractImageUrl(row), 'RobloxScripts.com', row.id);
      if (entry.image) stats.imagesDownloaded++; else stats.imagesUnavailable++;
      if (!isDuplicate(entry, existing, added)) { added.push(entry); stats.added++; pageAdded++; }
      else stats.duplicateCandidates++;
    }
    console.log('[RobloxScripts.com] Página ' + page + ': filas=' + payload.data.length + ', con código=' + pageCode + ', sin código=' + pageMissing + ', rechazadas=' + pageRejected + ', nuevas=' + pageAdded + '.');
    if (!payload.data.length || payload.data.length < 50 || page >= Number(payload.pagination?.totalPages || 999)) break;
    await sleep(WAIT_MS);
  }
  return added;
}
async function importRScripts(existing) {
  const key = process.env.RSCRIPTS_API_KEY || process.env.RSCRIPT_API_KEY;
  const stats = metricsFor('Rscripts.net');
  if (!key) { console.warn('[Rscripts.net] Omitido: falta RSCRIPTS_API_KEY.'); return []; }
  const added = [];
  for (let page = 1; page <= Math.min(MAX_PAGES, 200) && added.length < TARGET_LIMIT; page++) {
    const url = new URL('/v1/scripts', SOURCES.rscripts);
    url.search = new URLSearchParams({ page: String(page), limit: '48', sort: 'newest', freeOnly: 'true', includeScript: String(INCLUDE_CODE) }).toString();
    const payload = await fetchJson(url, { Authorization: 'Bearer ' + key });
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    stats.listings += rows.length;
    let pageCode = 0, pageMissing = 0, pageRejected = 0, pageAdded = 0;
    for (const row of rows) {
      if (added.length >= TARGET_LIMIT) break;
      const source = 'https://rscripts.net/script/' + encodeURIComponent(String(row.slug || ''));
      const rawUrl = safeUrl(row.rawScript, ['rscripts.net', 'www.rscripts.net']);
      const risk = row.risk?.score;
      if (Number.isFinite(risk) && risk > 3) {
        stats.rejected++; pageRejected++;
        recordRejection('Rscripts.net', 'risk_score_above_3');
        continue;
      }
      if (row.risk?.isObfuscated === true) {
        stats.rejected++; pageRejected++;
        recordRejection('Rscripts.net', 'obfuscated_script');
        continue;
      }
      let code = extractCode(row) || await fetchRawCode(rawUrl, 'Rscripts.net');
      const prepared = await prepareImportedCode(code, 'Rscripts.net');
      if (!prepared.ok) {
        stats.rejected++; pageRejected++; stats.missingCode++; pageMissing++;
        continue;
      }
      code = prepared.code;
      if (looksLikeCode(code)) { stats.codeFound++; pageCode++; }
      else { stats.missingCode++; pageMissing++; }
      const entry = makeEntry({
        id: row.id || row.slug, title: row.title, description: row.description,
        source, rawUrl, code, provider: 'Rscripts.net',
        game: row.game?.title || 'Roblox', author: row.creator?.username,
        tags: row.tags, risk: row.risk || null,
        loaderResolution: prepared.loaderResolution
      });
      if (!entry) { stats.rejected++; pageRejected++; continue; }
      entry.image = await downloadThumbnail(extractImageUrl(row), 'Rscripts.net', row.id || row.slug);
      if (entry.image) stats.imagesDownloaded++; else stats.imagesUnavailable++;
      if (!isDuplicate(entry, existing, added)) { added.push(entry); stats.added++; pageAdded++; }
      else stats.duplicateCandidates++;
    }
    console.log('[Rscripts.net] Página ' + page + ': filas=' + rows.length + ', con código=' + pageCode + ', sin código=' + pageMissing + ', rechazadas=' + pageRejected + ', nuevas=' + pageAdded + '.');
    if (!rows.length || rows.length < 48 || page >= Number(payload.meta?.totalPages || 999)) break;
    await sleep(WAIT_MS);
  }
  return added;
}
function htmlDecode(value) {
  return String(value).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
}
function extractCodeFromHtml(html) {
  const matches = [...String(html).matchAll(/<(?:pre|code)\b[^>]*>([\s\S]*?)<\/(?:pre|code)>/gi)];
  const candidates = matches.map(match => htmlDecode(match[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')));
  return candidates.sort((a, b) => b.length - a.length)[0] || '';
}
async function importAllowlistedPages(existing, discoveredUrls = []) {
  const stats = metricsFor('Web allowlist');
  const configuredUrls = String(process.env.RCC_BULK_SOURCE_URLS || '').split(/\s*,\s*/).filter(Boolean);
  const urls = [...new Set([...configuredUrls, ...discoveredUrls])].slice(0, 100);
  const added = [];
  stats.listings += urls.length;
  if (!urls.length) console.log('[Web allowlist] Sin URLs configuradas en RCC_BULK_SOURCE_URLS.');
  for (const value of urls) {
    if (added.length >= TARGET_LIMIT) break;
    const url = safeUrl(value, [...WEB_SOURCE_HOSTS]);
    if (!url) { console.warn('URL externa ignorada: dominio o protocolo no permitido.'); stats.rejected++; continue; }
    try {
      const html = await fetchText(url);
      const code = extractCode(extractCodeFromHtml(html) || (/<html\b/i.test(html) ? '' : html));
      if (looksLikeCode(code)) stats.codeFound++; else stats.missingCode++;
      const title = clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || new URL(url).pathname.split('/').pop(), 160);
      const provider = new URL(url).hostname.replace(/^www\./, '');
      const entry = makeEntry({ id: url, title, description: 'Ficha recogida desde una URL pública permitida.', source: url, rawUrl: null, code, provider, game: 'Roblox' });
      if (!entry) stats.rejected++;
      else if (!isDuplicate(entry, existing, added)) { added.push(entry); stats.added++; }
      else stats.duplicateCandidates++;
    } catch (error) { console.warn(providerName(url) + ': ' + error.message); }
    await sleep(WAIT_MS);
  }
  return added;
}
function providerName(url) { try { return new URL(url).hostname; } catch { return 'Fuente'; } }
async function searchWebUrls() {
  const queries = [
    'Roblox game scripts source code Luau',
    'Roblox Studio Luau modules scripts examples',
    'site:wearedevs.net/scripts Roblox',
    'site:rscripts.info Roblox script',
    'site:pastebin.com Roblox script',
    'site:robloxscripts.com/script Roblox',
    'site:scriptblox.com/script Roblox',
    'site:rscripts.net/script Roblox',
    'site:github.com Roblox game scripts Luau',
    'site:create.roblox.com/docs Luau scripts'
  ];
  const found = [];
  for (const query of queries) {
    if (process.env.SERPER_API_KEY) {
      const response = await fetchResponse('https://google.serper.dev/search', {
        method: 'POST', headers: { 'X-API-KEY': process.env.SERPER_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: query, num: 10 }), accept: 'application/json'
      });
      const payload = await response.json();
      for (const row of payload.organic || []) if (row.link) found.push(row.link);
    } else if (process.env.TAVILY_API_KEY) {
      const response = await fetchResponse('https://api.tavily.com/search', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query, search_depth: 'advanced', max_results: 10 }),
        accept: 'application/json'
      });
      const payload = await response.json();
      for (const row of payload.results || []) if (row.url) found.push(row.url);
    } else {
      break;
    }
    await sleep(250);
  }
  return [...new Set(found)].filter(value => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && WEB_SOURCE_HOSTS.has(url.hostname.toLowerCase());
    } catch { return false; }
  }).slice(0, 100);
}
function isDuplicate(entry, existing, batch) {
  const id = entry.id;
  const hash = entry.code_hash;
  const source = entry.source_url;
  return existing.ids.has(id) || existing.hashes.has(hash) || existing.sources.has(source)
    || batch.some(row => row.id === id || row.code_hash === hash || row.source_url === source);
}
function buildIndex(rows) {
  const ids = new Set(), hashes = new Set(), sources = new Set();
  for (const row of rows) {
    if (row.id) ids.add(row.id);
    if (row.code_hash) hashes.add(row.code_hash);
    if (row.source_url) sources.add(row.source_url);
    for (const url of row.compatibility?.sources || []) sources.add(url);
    if (row.code) hashes.add(sha256(normalizedCode(row.code)));
  }
  return { ids, hashes, sources };
}
async function main() {
  const storedCatalog = readCatalog();
  // This expansion is focused on Roblox games and Roblox Studio. Keep older
  // multi-platform catalog entries, but remove non-Roblox GitHub-source rows
  // created by this expansion run so unrelated platforms do not leak into it.
  const catalog = storedCatalog.filter(row => !(
    row.review?.provider === 'RCC Source Index'
    && row.platform !== 'roblox'
    && String(row.review?.importedAt || '').startsWith('2026-12-13')
  ));
  if (catalog.length !== storedCatalog.length) {
    writeCatalog(catalog);
    console.log('Retiradas ' + (storedCatalog.length - catalog.length) + ' fichas nuevas fuera del alcance Roblox.');
  }
  const existing = buildIndex(catalog);
  const collected = [];
  const reports = [];
  let discoveredUrls = [];
  if (process.env.SERPER_API_KEY || process.env.TAVILY_API_KEY) {
    try {
      discoveredUrls = await searchWebUrls();
      console.log('Búsqueda web: ' + discoveredUrls.length + ' páginas Roblox permitidas encontradas; se comprobarán para importar solo código reconocible.');
      reports.push({ source: 'Google search (Serper/Tavily)', discovered: discoveredUrls.length, status: 'filtered-import' });
    } catch (error) {
      reports.push({ source: 'Google search (Serper/Tavily)', status: 'error', error: error.message });
    }
  }
  const sources = [
    ['ScriptBlox', importScriptBlox],
    ['RobloxScripts.com', importRobloxScripts],
    ['Rscripts.net', importRScripts],
    ['Web allowlist', existing => importAllowlistedPages(existing, discoveredUrls)]
  ];
  for (const [name, importer] of sources) {
    try {
      const entries = await importer(existing);
      for (const entry of entries) {
        if (!isDuplicate(entry, existing, collected)) collected.push(entry);
      }
      reports.push({ source: name, added: entries.length, status: 'ok', metrics: metricsFor(name) });
    } catch (error) {
      reports.push({ source: name, added: 0, status: 'error', error: error.message });
      console.warn(name + ': ' + error.message);
    }
    if (collected.length >= TARGET_LIMIT) break;
  }
  const unique = collected.filter((entry, index, all) => all.findIndex(other => other.id === entry.id) === index);
  const next = catalog.concat(unique);
  const manifestBytes = Buffer.byteLength(JSON.stringify({ format: 'rcc-catalog-v1', total: next.length, parts: [] }));
  if (!DRY_RUN && unique.length) {
    writeCatalog(next);
    const verified = readCatalog();
    if (verified.length !== next.length) throw new Error('Verificación posterior a la escritura fallida.');
  }
  console.log('Diagnóstico por fuente: ' + JSON.stringify(SOURCE_METRICS, null, 2));
  console.log(JSON.stringify({
    dryRun: DRY_RUN,
    includeCode: INCLUDE_CODE,
    target: TARGET === 0 ? 'all_available' : TARGET,
    maxPagesPerSource: MAX_PAGES,
    catalogBefore: catalog.length,
    discovered: collected.length,
    added: unique.length,
    duplicatesSkipped: Math.max(0, collected.length - unique.length),
    catalogAfter: next.length,
    maxPartBytes: MAX_PART_BYTES,
    manifestBytes,
    reports
  }, null, 2));
}
if (require.main === module) main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
module.exports = {
  makeEntry, safeUrl, extractCode, looksLikeCode, extractCodeFromHtml,
  normalizedCode, buildIndex, detectExecutorApis, parseLoadstringHttpGetLoader,
  isAllowedLoaderUrl, looksLikeLuaSource, resolveLoaderHttpGet, prepareImportedCode, parseTarget
};
