/**
 * Tiny syntax check for every server file (no bundler needed).
 * Run with: npm run build
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

const files = [path.join(root, "index.js"), ...walk(path.join(root, "api", "src"))];
let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failed += 1;
    console.error(`[check] ${path.relative(root, file)} failed:\n${result.stderr}`);
  }
}

if (failed) {
  console.error(`[check] ${failed} file(s) failed syntax check.`);
  process.exit(1);
}
console.log(`[check] ${files.length} server files parsed successfully.`);
