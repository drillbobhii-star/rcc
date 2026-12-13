import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(root, "functions", "api", "rcc-ai.ts");
const compiler = path.join(root, "node_modules", "typescript", "bin", "tsc");

const result = spawnSync(process.execPath, [
  compiler,
  "--noEmit",
  "--strict",
  "--skipLibCheck",
  "--target", "ES2022",
  "--module", "ESNext",
  "--moduleResolution", "Bundler",
  "--lib", "ES2022,DOM,DOM.Iterable",
  entry
], {
  cwd: root,
  encoding: "utf8"
});

if (result.error) throw result.error;
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.status !== 0) process.exit(result.status ?? 1);

console.log("RCC AI Cloudflare Function: TypeScript CLI checks passed.");
