import assert from "node:assert/strict";
import fs from "node:fs";

const workflow = fs.readFileSync(new URL("../.github/workflows/import-configured-public-sources.yml", import.meta.url), "utf8");

assert.match(workflow, /contents: write[\s\S]*pull-requests: write/, "Workflow needs contents and pull request write permissions");
assert.match(workflow, /GH_TOKEN: \$\{\{ github\.token \}\}/, "gh CLI must use the workflow token");
assert.match(workflow, /BRANCH="automation\/public-sources-import"/, "Imports must use a dedicated automation branch");
assert.match(workflow, /git push --force origin "HEAD:refs\/heads\/\$BRANCH"/, "Push must be confined to the automation branch");
assert.match(workflow, /gh pr list --base main --head "\$BRANCH" --state open/, "Workflow must reuse an existing open import PR");
assert.match(workflow, /gh pr create[\s\S]*--base main[\s\S]*--head "\$BRANCH"/, "Workflow must create a reviewable PR when none exists");
assert.doesNotMatch(workflow, /git push origin "HEAD:\$\{GITHUB_REF_NAME\}"/, "Workflow must never push catalog changes to the triggering branch");

console.log("RCC configured public source publisher checks passed: validated changes go through a reusable PR branch.");
