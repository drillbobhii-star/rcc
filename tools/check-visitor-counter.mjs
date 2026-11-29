import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync("index.html", "utf8");
const script = readFileSync("assets/visitor-counter.js", "utf8");

assert.match(html, /id="visitorBadge"/);
assert.match(html, /id="visitorCount"/);
assert.match(html, /id="mobileVisitors"/);
assert.match(html, /id="mobileVisitorCount"/);
assert.match(html, /assets\/visitor-counter\.js\?v=1/);

function makeElements() {
  return {
    visitorCount: { textContent: "—" },
    mobileVisitorCount: { textContent: "—" },
  };
}

async function run(response, expectedFetchCheck) {
  const elements = makeElements();
  const errors = [];
  const context = {
    document: { getElementById: id => elements[id] || null },
    fetch: async (...args) => {
      expectedFetchCheck(...args);
      return response;
    },
    Intl,
    console: { error: (...args) => errors.push(args) },
  };
  const pending = vm.runInNewContext(script, context);
  await pending;
  return { elements, errors };
}

{
  const result = await run(
    { ok: true, json: async () => ({ total: 1234 }) },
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
  const renderedCount = result.elements.visitorCount.textContent;
  // Node runners may lack Spanish ICU data and fall back to ungrouped digits.
  assert.match(renderedCount, /^1[.,]?234$/);
  assert.equal(result.elements.mobileVisitorCount.textContent, renderedCount);
  assert.equal(result.errors.length, 0);
}

{
  const result = await run({ ok: false, status: 503 }, () => {});
  assert.equal(result.elements.visitorCount.textContent, "—");
  assert.equal(result.elements.mobileVisitorCount.textContent, "—");
  assert.equal(result.errors.length, 1);
}

{
  const result = await run(
    { ok: true, json: async () => ({ total: "1234" }) },
    () => {},
  );
  assert.equal(result.elements.visitorCount.textContent, "—");
  assert.equal(result.elements.mobileVisitorCount.textContent, "—");
  assert.equal(result.errors.length, 1);
}

{
  const context = {
    document: { getElementById: () => null },
    fetch: async () => { throw new Error("No debe realizar fetch sin contador."); },
    Intl,
    console,
  };
  await vm.runInNewContext(script, context);
}

console.log("Visitor counter frontend OK: markup, same-origin POST, cookie credentials, number rendering and graceful failure.");
