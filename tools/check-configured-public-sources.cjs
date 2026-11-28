process.env.RCC_BULK_IMPORT_INCLUDE_CODE = '1';

// Regression tests for owner-configured public Lua/Luau source URLs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { readCatalog, writeCatalog } = require('./catalog-store.cjs');
const {
  parseList,
  parseAllowedHosts,
  isPublicHttpsUrl,
  downloadAllowedSource,
  importConfiguredPublicSources
} = require('./import-configured-public-sources.cjs');

const HOST = 'raw.githubusercontent.com';
const MIRROR = 'cdn.example.org';
const URL_ONE = 'https://raw.githubusercontent.com/owner/project/main/one.lua';
const LUA_SOURCE = [
  '-- Public Lua/Luau source fixture',
  'local Players = game:GetService("Players")',
  'local value = "inert source text"',
  'return Players.LocalPlayer and value'
].join('\n');

function sha(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function fixtureRecord() {
  const code = 'local existing = 7\nreturn existing';
  return {
    id: 'existing-rcc-record',
    name: 'Existing entry',
    description: 'Existing catalogue fixture.',
    code,
    code_hash: sha(code),
    image: '/assets/script-thumbnails/existing.webp',
    created_at: '2026-01-01T00:00:00.000Z'
  };
}

function makeFixture(rows) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rcc-public-source-test-'));
  fs.mkdirSync(path.join(root, 'netlify', 'functions', 'lib'), { recursive: true });
  writeCatalog(rows, root);
  return root;
}

function snapshot(root) {
  const files = [];
  for (const name of ['scripts.json']) files.push(name);
  for (const name of fs.readdirSync(path.join(root, 'catalog')).sort()) files.push(path.join('catalog', name));
  const idsPath = path.join('netlify', 'functions', 'lib', 'catalog-ids.json');
  if (fs.existsSync(path.join(root, idsPath))) files.push(idsPath);
  return Object.fromEntries(files.map(name => [
    name,
    fs.readFileSync(path.join(root, name)).toString('base64')
  ]));
}

function luaResponse(code = LUA_SOURCE, contentType = 'text/plain') {
  return new Response(code, { status: 200, headers: { 'content-type': contentType } });
}

async function main() {
  assert.deepEqual(parseList('https://a.example/a.lua\nhttps://b.example/b.lua'), [
    'https://a.example/a.lua', 'https://b.example/b.lua'
  ]);
  assert(parseAllowedHosts('raw.githubusercontent.com,cdn.example.org').has(HOST));
  assert(isPublicHttpsUrl(URL_ONE, new Set([HOST])));
  assert.equal(isPublicHttpsUrl('http://raw.githubusercontent.com/a.lua', new Set([HOST])), false);
  assert.equal(isPublicHttpsUrl('https://evil.raw.githubusercontent.com/a.lua', new Set([HOST])), false);
  assert.equal(isPublicHttpsUrl('https://127.0.0.1/a.lua', new Set(['127.0.0.1'])), false);
  assert.equal(isPublicHttpsUrl('https://raw.githubusercontent.com:8443/a.lua', new Set([HOST])), false);

  // Valid direct Lua/Luau source is retained as inert text and committed only with apply=true.
  {
    const root = makeFixture([fixtureRecord()]);
    try {
      const before = readCatalog(root);
      const result = await importConfiguredPublicSources({
        root,
        rows: before,
        urls: [URL_ONE],
        allowedHosts: new Set([HOST]),
        apply: true,
        maxUrls: 20,
        target: 100,
        delayMs: 0,
        minimumDelayMs: 0,
        sleepImpl: async () => {},
        fetchImpl: async (url, options) => {
          assert.equal(new URL(url).hostname, HOST);
          assert.equal(options.method, 'GET');
          assert.equal(options.redirect, 'manual');
          return luaResponse();
        }
      });

      assert.equal(result.summary.added, 1, JSON.stringify(result.summary));
      assert.equal(result.summary.catalogBefore, 1);
      assert.equal(result.summary.catalogAfter, 2);
      assert.equal(result.summary.byHost[HOST].added, 1);

      const after = readCatalog(root);
      assert.equal(after.length, 2);
      assert.equal(after[0].id, before[0].id);
      assert.equal(after[1].code, LUA_SOURCE);
      assert.equal(after[1].code_hash, sha(LUA_SOURCE));
      assert.equal(after[1].name, 'one');
      assert(!/https?:\/\//i.test(after[1].name));
      assert(!/https?:\/\//i.test(after[1].description));
      assert.equal(after[1].review.status, 'unverified');
      assert.equal(after[1].source_url, URL_ONE);
      assert.equal(after[1].created_at.length > 0, true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  // Invalid source content never writes or alters a catalogue entry.
  for (const [name, response] of [
    ['HTML MIME', () => luaResponse('<!doctype html><html><body>blocked</body></html>', 'text/html')],
    ['HTML body', () => luaResponse('<html><body>not source</body></html>')],
    ['JSON', () => luaResponse('{"code":"local x = 1"}', 'application/json')],
    ['empty', () => luaResponse('')],
    ['error page', () => luaResponse('404 Not Found')],
    ['not Lua', () => luaResponse('This is an ordinary web page with no source code.')],
    ['Lua loader stub', () => luaResponse('loadstring(game:HttpGet("https://raw.githubusercontent.com/x/y/main/a.lua"))()')],
    ['blocked keyword', () => luaResponse('local keylogger = true\nreturn keylogger')]
  ]) {
    const root = makeFixture([fixtureRecord()]);
    try {
      const before = snapshot(root);
      const result = await importConfiguredPublicSources({
        root,
        rows: readCatalog(root),
        urls: [URL_ONE],
        allowedHosts: new Set([HOST]),
        apply: true,
        delayMs: 0,
        minimumDelayMs: 0,
        sleepImpl: async () => {},
        fetchImpl: async () => response()
      });
      assert.equal(result.summary.added, 0, name);
      assert.deepEqual(snapshot(root), before, name + ' must leave the catalog byte-for-byte unchanged');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  // Disallowed source domains are rejected without making a network request.
  {
    let calls = 0;
    const result = await downloadAllowedSource('https://evil.example/script.lua', {
      allowedHosts: new Set([HOST]),
      fetchImpl: async () => { calls++; throw new Error('must not fetch'); }
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'source_url_not_allowlisted');
    assert.equal(calls, 0);
  }

  // Redirects are checked individually; approved redirect works, external redirect is stopped.
  {
    let calls = 0;
    const allowed = await downloadAllowedSource(URL_ONE, {
      allowedHosts: new Set([HOST, MIRROR]),
      fetchImpl: async (url, options) => {
        calls++;
        assert.equal(options.redirect, 'manual');
        if (calls === 1) return new Response(null, { status: 302, headers: { location: 'https://' + MIRROR + '/one.lua' } });
        return luaResponse();
      }
    });
    assert.equal(allowed.ok, true);
    assert.equal(allowed.redirects, 1);

    calls = 0;
    const blocked = await downloadAllowedSource(URL_ONE, {
      allowedHosts: new Set([HOST]),
      fetchImpl: async () => {
        calls++;
        return new Response(null, { status: 302, headers: { location: 'https://evil.example/payload.lua' } });
      }
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'redirect_target_not_allowlisted');
    assert.equal(calls, 1);
  }

  // No more than three redirects are followed.
  {
    let calls = 0;
    const result = await downloadAllowedSource(URL_ONE, {
      allowedHosts: new Set([HOST]),
      fetchImpl: async () => {
        calls++;
        return new Response(null, {
          status: 302,
          headers: { location: 'https://' + HOST + '/redirect-' + calls + '.lua' }
        });
      }
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'too_many_redirects');
    assert.equal(calls, 4);
  }

  // Response byte limit is enforced even when Content-Length is absent.
  {
    const oversized = await downloadAllowedSource(URL_ONE, {
      allowedHosts: new Set([HOST]),
      maxBytes: 64,
      fetchImpl: async () => luaResponse('-- ' + 'x'.repeat(100) + '\nlocal value = 1')
    });
    assert.equal(oversized.ok, false);
    assert.equal(oversized.reason, 'response_too_large');
  }

  // 429 is retried with a pause; the successful response is then accepted.
  {
    let calls = 0;
    const delays = [];
    const integrated = await importConfiguredPublicSources({
      rows: [],
      urls: [URL_ONE],
      allowedHosts: new Set([HOST]),
      apply: false,
      delayMs: 0,
      minimumDelayMs: 0,
      baseRetryMs: 100,
      maxRetries: 2,
      sleepImpl: async ms => { delays.push(ms); },
      fetchImpl: async () => {
        calls++;
        if (calls === 1) return new Response('', { status: 429, headers: { 'retry-after': '0' } });
        return luaResponse();
      }
    });
    assert.equal(calls, 2);
    assert.equal(integrated.summary.added, 1);
    assert.equal(integrated.summary.retryCount, 1);
    assert(delays.some(ms => ms >= 100));
  }

  // Hash deduplication and stage-one URL/target caps prevent uncontrolled growth.
  {
    const root = makeFixture([fixtureRecord()]);
    try {
      const sameCode = LUA_SOURCE;
      const result = await importConfiguredPublicSources({
        root,
        rows: readCatalog(root),
        urls: [
          URL_ONE,
          'https://raw.githubusercontent.com/owner/project/main/two.lua',
          'https://raw.githubusercontent.com/owner/project/main/three.lua'
        ],
        allowedHosts: new Set([HOST]),
        maxUrls: 2,
        target: 100,
        apply: false,
        delayMs: 0,
        minimumDelayMs: 0,
        sleepImpl: async () => {},
        fetchImpl: async () => luaResponse(sameCode)
      });
      assert.equal(result.summary.inspected, 2);
      assert.equal(result.summary.added, 1);
      assert.equal(result.summary.duplicates, 1);
      assert.equal(result.summary.urlsSkippedByCap, 1);
      assert.equal(result.summary.catalogAfter, 2);
      assert.equal(readCatalog(root).length, 1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  console.log('RCC configured public source checks passed (Lua, HTML/JSON/errors, allowlist, redirects, size, 429, hash dedupe, caps, dry-run).');
}

main().catch(error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
