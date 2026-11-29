import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const parserSource = readFileSync("functions/api/lib/youtube-search.ts", "utf8")
  .replace(/^export type YouTubeVideo.*;\s*$/m, "")
  .replace(/^export /gm, "");
const parserCode = stripTypeScriptTypes(parserSource, { mode: "transform" });
const parser = new Function("JSON", parserCode + "\nreturn { parseYouTubeResults };")(JSON);

const fixture = '<script>var ytInitialData = {"contents":{"videoRenderer":{"videoId":"abcdefghijk","title":{"simpleText":"Blox Fruits Infinite Yield Hub Script"},"ownerText":{"simpleText":"RCC Demo Channel"}}}};</script>';
const parsed = parser.parseYouTubeResults(fixture);
assert.equal(parsed.length, 1);
assert.equal(parsed[0].id, "abcdefghijk");
assert.equal(parsed[0].channel, "RCC Demo Channel");

const originalFetch = globalThis.fetch;
globalThis.fetch = async (target, init) => {
  assert.match(String(target), /^https:\/\/www\.youtube\.com\/results\?/);
  assert.equal(init.headers["Accept-Language"], "en-US,en;q=0.9");
  return new Response(fixture, { status: 200, headers: { "Content-Type": "text/html" } });
};

try {
  const source = readFileSync("functions/api/script-video.ts", "utf8")
    .replace(/^import .*;\s*$/gm, "")
    .replace(/^export /gm, "");
  const code = stripTypeScriptTypes(source, { mode: "transform" });
  const handler = new Function(
    "ids", "parseYouTubeResults", "fetch", "AbortSignal", "Response", "URL", "TextDecoder",
    "console", code + "\nreturn { onRequest, matchVideos };",
  )(
    ["rcc2_original_001"], parser.parseYouTubeResults, globalThis.fetch, AbortSignal,
    Response, URL, TextDecoder, console,
  );

  const invalid = await handler.onRequest({
    request: new Request("https://rcc.test/api/script-video?id=not-allowed&name=Test&game=Blox%20Fruits"),
  });
  assert.equal(invalid.status, 400);

  const wrongMethod = await handler.onRequest({
    request: new Request("https://rcc.test/api/script-video", { method: "POST" }),
  });
  assert.equal(wrongMethod.status, 405);

  const valid = await handler.onRequest({
    request: new Request("https://rcc.test/api/script-video?id=rcc2_original_001&name=Infinite%20Yield%20Hub&game=Blox%20Fruits"),
  });
  assert.equal(valid.status, 200);
  const body = await valid.json();
  assert.equal(body.videos.length, 1);
  assert.equal(body.videos[0].id, "abcdefghijk");
  assert.equal(body.source, "YouTube");
} finally {
  globalThis.fetch = originalFetch;
}

console.log("Cloudflare script-video tests passed.");
