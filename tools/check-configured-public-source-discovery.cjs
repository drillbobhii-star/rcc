process.env.RCC_BULK_IMPORT_INCLUDE_CODE = '1';

// Regression tests for controlled discovery from public source indexes and feeds.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  parseIndexDocument,
  discoverConfiguredSourceUrls
} = require('./discover-configured-public-sources.cjs');
const {
  importConfiguredPublicSources,
  downloadAllowedIndex
} = require('./import-configured-public-sources.cjs');
const { readCatalog, writeCatalog } = require('./catalog-store.cjs');

const INDEX_HOST = 'api.github.com';
const CODE_HOST = 'raw.githubusercontent.com';
const INDEX_URL = 'https://api.github.com/repos/example/public-scripts/contents/roblox?ref=main';
const SCRIPT_URL = 'https://raw.githubusercontent.com/example/public-scripts/main/roblox/one.lua';
const LUA_SOURCE = [
  '-- discovered fixture',
  'local Players = game:GetService("Players")',
  'return Players.LocalPlayer'
].join('\n');

function fixtureRecord() {
  return {
    id: 'existing-record',
    name: 'Existing record',
    description: 'Catalog fixture',
    code: 'local existing = true',
    code_hash: 'existing-hash',
    image: '/assets/existing.webp',
    created_at: '2026-01-01T00:00:00.000Z'
  };
}

function makeRoot(rows) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rcc-source-discovery-'));
  fs.mkdirSync(path.join(root, 'netlify', 'functions', 'lib'), { recursive: true });
  writeCatalog(rows, root);
  return root;
}

function snapshot(root) {
  const names = ['scripts.json'];
  for (const name of fs.readdirSync(path.join(root, 'catalog')).sort()) {
    names.push(path.join('catalog', name));
  }
  const ids = path.join('netlify', 'functions', 'lib', 'catalog-ids.json');
  if (fs.existsSync(path.join(root, ids))) names.push(ids);
  return Object.fromEntries(names.map(name => [
    name,
    fs.readFileSync(path.join(root, name)).toString('base64')
  ]));
}

async function main() {
  // JSON repository listings (for example GitHub Contents API) expose download_url values.
  {
    const parsed = parseIndexDocument(JSON.stringify([
      { name: 'one.lua', download_url: SCRIPT_URL },
      { name: 'two.luau', download_url: 'https://raw.githubusercontent.com/example/public-scripts/main/two.luau' },
      { name: 'README.md', download_url: 'https://raw.githubusercontent.com/example/public-scripts/main/README.md' }
    ]), 'application/json; charset=utf-8');
    assert.equal(parsed.ok, true);
    assert.equal(parsed.format, 'json');
    assert.equal(parsed.candidates.length, 3);
    assert(parsed.candidates.includes(SCRIPT_URL));
  }

  // Plain URL lists and RSS/Atom-style feeds are parsed as URL tokens only.
  {
    const list = parseIndexDocument(
      SCRIPT_URL + '\nhttps://raw.githubusercontent.com/example/public-scripts/main/two.luau\n',
      'text/plain'
    );
    assert.equal(list.ok, true);
    assert.equal(list.candidates.length, 2);

    const feed = parseIndexDocument(
      '<rss><channel><item><link>' + SCRIPT_URL + '</link></item></channel></rss>',
      'application/rss+xml'
    );
    assert.equal(feed.ok, true);
    assert(feed.candidates.includes(SCRIPT_URL));
  }

  assert.equal(parseIndexDocument('<!doctype html><html><body>search page</body></html>', 'text/html').reason, 'index_html');
  assert.equal(parseIndexDocument('', 'text/plain').reason, 'index_empty');
  assert.equal(parseIndexDocument('{bad json', 'application/json').reason, 'index_invalid_json');

  // An index outside its separately configured exact-host allowlist is never fetched.
  {
    let calls = 0;
    const discovery = await discoverConfiguredSourceUrls({
      indexUrls: [INDEX_URL],
      maxIndexes: 5,
      isAllowedUrl: () => false,
      fetchIndex: async () => { calls++; throw new Error('must not fetch'); }
    });
    assert.equal(calls, 0);
    assert.equal(discovery.summary.indexesRejectedByDomain, 1);
    assert.equal(discovery.summary.feedDiscoveredUrls, 0);
  }

  // Index fetching shares the same HTTPS, exact-host, redirect and 150 KB restrictions.
  {
    let calls = 0;
    const blocked = await downloadAllowedIndex(INDEX_URL, {
      allowedHosts: new Set([INDEX_HOST]),
      fetchImpl: async () => {
        calls++;
        return new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example/index.json' }
        });
      }
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'index_redirect_target_not_allowlisted');
    assert.equal(calls, 1);

    const oversized = await downloadAllowedIndex(INDEX_URL, {
      allowedHosts: new Set([INDEX_HOST]),
      maxBytes: 64,
      fetchImpl: async () => new Response('{"items":"' + 'x'.repeat(200) + '"}', {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    });
    assert.equal(oversized.ok, false);
    assert.equal(oversized.reason, 'index_response_too_large');
  }

  // End-to-end: discover a JSON repository listing, validate each code URL, and summarize rejects.
  // Dry-run is the default; no catalog bytes are changed.
  {
    const root = makeRoot([fixtureRecord()]);
    try {
      const before = snapshot(root);
      let indexCalls = 0;
      let codeCalls = 0;
      const result = await importConfiguredPublicSources({
        root,
        rows: readCatalog(root),
        indexUrls: [INDEX_URL],
        indexAllowedHosts: new Set([INDEX_HOST]),
        allowedHosts: new Set([CODE_HOST]),
        maxIndexes: 5,
        maxUrls: 20,
        target: 100,
        delayMs: 0,
        sleepImpl: async () => {},
        fetchImpl: async url => {
          if (url === INDEX_URL) {
            indexCalls++;
            return new Response(JSON.stringify([
              { name: 'one.lua', download_url: SCRIPT_URL },
              { name: 'evil.lua', download_url: 'https://evil.example/evil.lua' },
              { name: 'README.md', download_url: 'https://raw.githubusercontent.com/example/public-scripts/main/README.md' }
            ]), {
              status: 200,
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }
          codeCalls++;
          assert.equal(url, SCRIPT_URL);
          return new Response(LUA_SOURCE, {
            status: 200,
            headers: { 'content-type': 'text/plain' }
          });
        }
      });

      assert.equal(result.apply, false);
      assert.equal(indexCalls, 1);
      assert.equal(codeCalls, 1);
      assert.equal(result.summary.indexesFetched, 1);
      assert.equal(result.summary.feedDiscoveredUrls, 3);
      assert.equal(result.summary.discoveredUrls, 3);
      assert.equal(result.summary.uniqueDiscoveredUrls, 3);
      assert.equal(result.summary.validatedUrls, 1);
      assert.equal(result.summary.rejectedByDomain, 1);
      assert.equal(result.summary.rejectedByFormat, 1);
      assert.equal(result.summary.added, 1);
      assert.deepEqual(snapshot(root), before, 'dry-run must not modify catalog files');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }

  // Existing owner-entered raw URLs without a file extension remain supported.
  {
    const noExtensionUrl = 'https://raw.githubusercontent.com/example/public-scripts/main/roblox/raw-script';
    const result = await importConfiguredPublicSources({
      rows: [],
      urls: [noExtensionUrl],
      allowedHosts: new Set([CODE_HOST]),
      apply: false,
      delayMs: 0,
      sleepImpl: async () => {},
      fetchImpl: async url => {
        assert.equal(url, noExtensionUrl);
        return new Response(LUA_SOURCE, {
          status: 200,
          headers: { 'content-type': 'text/plain' }
        });
      }
    });
    assert.equal(result.summary.validatedUrls, 1);
    assert.equal(result.summary.added, 1);
    assert.equal(result.summary.rejectedByFormat, 0);
  }

  // Multiple indexes are capped, and index failures are visible in the summary.
  {
    let calls = 0;
    const discovery = await discoverConfiguredSourceUrls({
      indexUrls: [INDEX_URL, INDEX_URL + '&page=2'],
      maxIndexes: 1,
      isAllowedUrl: url => new URL(url).hostname === INDEX_HOST,
      fetchIndex: async () => {
        calls++;
        return { ok: false, reason: 'index_html' };
      }
    });
    assert.equal(calls, 1);
    assert.equal(discovery.summary.indexesInspected, 1);
    assert.equal(discovery.summary.indexesSkippedByCap, 1);
    assert.equal(discovery.summary.indexesRejectedByFormat, 1);
    assert.equal(discovery.summary.indexRejected.index_html, 1);
  }

  console.log('RCC configured public source discovery checks passed (JSON repo indexes, text/RSS feeds, allowlists, redirects, size, format rejects, dry-run, index caps).');
}

main().catch(error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
