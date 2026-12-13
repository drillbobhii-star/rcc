import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../assets/rcc-ai-tools.js", import.meta.url), "utf8");
let currentState = {
  section: "all", studio: false, view: "", query: "", scroll: 0, limit: 50,
  device: "all", platform: "all", executor: "all", type: "all",
  tag: "", environment: "all", verification: "all", review: "all",
  sort: "newest", game: "all", origin: "all"
};
const calls = { openedScripts: [], obfuscator: [] };
const scripts = {
  "game-1": {
    id: "game-1", name: "Blox Fruits Autofarm", game: "Blox Fruits",
    platform: "roblox", catalog_section: "games", type: "loadstring",
    device: "pc", description: "Example metadata only.", tags: ["autofarm"],
    compatibility: { verification: "unverified" }, created_at: "2026-12-01"
  }
};
const grid = {
  querySelectorAll(selector) {
    assert.equal(selector, "[data-script-id]");
    return [{ dataset: { scriptId: "game-1" } }];
  }
};
const select = values => ({ options: values.map(value => ({ value })) });
const elements = {
  scripts: grid,
  resultCount: { textContent: "1 de 1 scripts" },
  tagFilter: select(["", "autofarm"]),
  environmentFilter: select(["all", "lua", "client"]),
  verificationFilter: select(["all", "unverified", "verified"]),
  reviewFilter: select(["all", "patched", "pending"]),
  sortOrder: select(["original", "newest", "az", "za"]),
  gameFilter: select(["all", "Blox Fruits"]),
  originFilter: select(["all", "original", "community"])
};

const document = {
  body: { classList: { contains: name => name === "lab-open" } },
  getElementById(id) { return elements[id] || null; }
};

const navigation = {
  status: () => "ready",
  complete: () => true,
  expandIndex: async () => true,
  state: () => ({ ...currentState }),
  restore: next => { currentState = { ...next }; },
  setFiltersOpen: open => Boolean(open),
  closeScript: () => true,
  section: (section, options = {}) => {
    currentState = { ...currentState, section, studio: options.studio === true, view: options.view || "" };
  },
  script: id => scripts[id] || null,
  loadScript: async id => scripts[id] || null
};

const window = {
  RCCNavigation: navigation,
  rccOpenNotificationScript: id => calls.openedScripts.push(id),
  openRccLab: code => calls.obfuscator.push(code)
};
vm.runInNewContext(source, { window, document });

assert.equal(window.RCCAI.version, 1);
assert.equal(window.RCCAI.toolDefinitions.length, 8);

const search = await window.RCCAI.execute("rcc_search_catalog", {
  query: "Blox Fruits autofarm", section: "games", limit: 3
});
assert.equal(currentState.section, "games");
assert.equal(currentState.query, "Blox Fruits autofarm");
assert.equal(search.results[0].id, "game-1");
assert.equal("code" in search.results[0], false);
assert.equal("source_url" in search.results[0], false);

const navigationResult = await window.RCCAI.execute("rcc_navigate", { section: "studio" });
assert.equal(navigationResult.opened, true);
assert.equal(currentState.studio, true);

const filters = await window.RCCAI.execute("rcc_apply_filters", {
  verification: "unverified", sort: "newest", device: "pc"
});
assert.equal(filters.applied.verification, "unverified");
assert.equal(currentState.device, "pc");
await assert.rejects(
  window.RCCAI.execute("rcc_apply_filters", { verification: "made-up-value" }),
  /no existe/
);

const filtersOpen = await window.RCCAI.execute("rcc_toggle_filters", { open: true });
assert.equal(filtersOpen.open, true);
const closedScript = await window.RCCAI.execute("rcc_close_script", {});
assert.equal(closedScript.closed, true);

const opened = await window.RCCAI.execute("rcc_open_script", { id: "game-1" });
assert.equal(opened.opened, true);
assert.deepEqual(calls.openedScripts, ["game-1"]);
assert.equal("code" in opened.script, false);

const lab = await window.RCCAI.execute("rcc_open_obfuscator", { code: "print('hello')" });
assert.equal(lab.opened, true);
assert.equal(lab.transformed, false);
assert.deepEqual(calls.obfuscator, ["print('hello')"]);

await assert.rejects(
  window.RCCAI.execute("run_arbitrary_javascript", {}),
  /no está permitida/
);

console.log("RCC AI tool bridge: all checks passed.");
