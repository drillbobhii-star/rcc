import assert from "node:assert/strict";
import fs from "node:fs";

const read = path => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const dispatcher = read("../.github/workflows/collector-schedule-dispatcher.yml");
const bulk = read("../.github/workflows/bulk-import.yml");
const expansion = read("../.github/workflows/expand-static-catalog.yml");
const sources = read("../.github/workflows/import-configured-public-sources.yml");
const adminApi = read("../functions/api/admin-dashboard.ts");
const adminUi = read("../assets/admin-dashboard.js");

assert.match(dispatcher, /secrets\.RCC_COLLECTOR_TOKEN/, "Dispatcher must use the dedicated collector token");
assert.match(dispatcher, /dispatchQueue/, "Dispatcher must persist remaining work in the schedule variable");
assert.match(dispatcher, /activeStatuses/, "Dispatcher must detect active and queued child workflows");
assert.match(dispatcher, /const \[nextCollector, \.\.\.remaining\] = queue/, "Dispatcher must dispatch only the first queued collector");
assert.equal((dispatcher.match(/createWorkflowDispatch\(/g) || []).length, 1, "Dispatcher should have one child-dispatch call site");

for (const [name, workflow] of [["bulk import", bulk], ["catalog expansion", expansion], ["configured public sources", sources]]) {
  assert.match(workflow, /group: rcc-catalog-writer/, name + " must share the catalog writer lock");
  assert.doesNotMatch(workflow, /^  schedule:/m, name + " must not bypass the central dispatcher with its own schedule");
}

assert.match(adminApi, /async function queueCollectorDispatches/, "Admin API must enqueue manual collector requests");
assert.match(adminApi, /collector-schedule-dispatcher\.yml\/dispatches/, "Manual collector requests must trigger the central dispatcher");
assert.match(adminApi, /action === "dispatchCollectors"/, "Admin API must accept one batch queue request");
assert.match(adminUi, /action: "dispatchCollectors"/, "Admin UI must enqueue selected collectors in one request");
assert.doesNotMatch(adminUi, /for \(const id of selected\)\s*\{\s*await postAction\(\{ action: "dispatchCollector"/, "Admin UI must not dispatch child workflows one by one directly");

console.log("RCC collector queue checks passed: one writer at a time, scheduled and manual requests share the dispatcher.");
