// JavaScript server needs no transpilation step. This script verifies every
// source file parses as valid ESM before deployments report a successful build.
import { readdir } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");

async function collect(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await collect(full)));
    else if (entry.name.endsWith(".js")) files.push(full);
  }
  return files;
}

// Entry files at the repository root + every module under src/.
const files = [
  path.join(root, "index.js"),
  path.join(root, "dev.js"),
  ...(await collect(path.join(root, "src"))),
];
let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { stdio: "inherit" });
  if (result.status !== 0) failed = true;
}
if (failed) process.exit(1);
console.log(`[build-check] ${files.length} server files parsed successfully.`);
