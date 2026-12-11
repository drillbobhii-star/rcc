import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync("index.html", "utf8");
const script = readFileSync("assets/visitor-counter.js", "utf8");

for (const publicCounterId of ["visitorBadge", "visitorCount", "mobileVisitors", "mobileVisitorCount"]) {
  assert.equal(html.includes(publicCounterId), false, "The visitor total must not appear in public markup.");
}
assert.doesNotMatch(html, /VISITANTES/i);
assert.match(html, /assets\/visitor-counter\.js\?v=2/);
assert.doesNotMatch(script, /visitorCount|mobileVisitorCount|payload\.total/);

async function run(response, expectedFetchCheck) {
  const errors = [];
  const context = {
    // The tracking script must work without any counter elements in the page.
    document: { getElementById: () => null },
    fetch: async (...args) => {
      expectedFetchCheck(...args);
      return response;
    },
    console: { error: (...args) => errors.push(args) },
  };
  await vm.runInNewContext(script, context);
  return { errors };
}

{
  const result = await run(
    { ok: true, json: async () => ({ tracked: true }) },
    (url, options) => {
      assert.equal(url, "/api/visitors");
      assert.equal(options.method, "POST");
      assert.equal(options.credentials, "same-origin");
      assert.equal(options.cache, "no-store");
      assert.equal(options.headers.Accept, "application/json");
      assert.equal(options.headers["Content-Type"], "application/json");
      assert.equal(options.body, "{}");
    },
  );
  assert.equal(result.errors.length, 0);
}

{
  const result = await run({ ok: false, status: 503 }, () => {});
  assert.equal(result.errors.length, 1);
}

console.log("Visitor tracking OK: no public counter, private same-origin tracking and graceful failure.");
