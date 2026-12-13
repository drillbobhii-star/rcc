import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(root, "functions", "api", "rcc-ai.ts");
const options = {
  noEmit: true,
  strict: true,
  skipLibCheck: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"]
};
const program = ts.createProgram([entry], options);
const diagnostics = ts.getPreEmitDiagnostics(program);
const errors = diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error);
if (errors.length) {
  const format = ts.formatDiagnosticsWithColorAndContext(errors, {
    getCurrentDirectory: () => root,
    getCanonicalFileName: name => name,
    getNewLine: () => "\n"
  });
  console.error(format);
  assert.equal(errors.length, 0, "RCC AI Cloudflare Function must type-check.");
}
console.log("RCC AI Cloudflare Function: TypeScript checks passed.");
