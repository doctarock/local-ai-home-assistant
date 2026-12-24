import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Every other installed plugin (catalog plugins under plugins/_catalog, Nova's own plugins/nova-*);
// nova-runtime itself owns these internals.
const PLUGINS_ROOT = path.resolve(REPO_ROOT, "..", "..");
const OWN_PLUGIN_DIR = path.resolve(REPO_ROOT, "..");
const FORBIDDEN_PLUGIN_IMPORTS = [
  "observer-task-storage",
  "observer-task-storage-io",
  "workspace-transaction-service",
  "task-flight-recorder-service"
];

async function listJavaScriptFiles(root) {
  const out = [];
  async function walk(current) {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || full === OWN_PLUGIN_DIR) continue;
        await walk(full);
        continue;
      }
      if (entry.isFile() && /\.m?js$/i.test(entry.name)) {
        out.push(full);
      }
    }
  }
  await walk(root);
  return out;
}

test("plugins do not import core task or transaction internals directly", async () => {
  const files = await listJavaScriptFiles(PLUGINS_ROOT);
  assert.ok(files.length > 50, `expected the installed plugins under ${PLUGINS_ROOT}, found ${files.length} files`);
  const violations = [];
  for (const file of files) {
    const content = await fs.readFile(file, "utf8");
    for (const forbidden of FORBIDDEN_PLUGIN_IMPORTS) {
      const importPattern = new RegExp(`from\\s+["'][^"']*${forbidden}\\.js["']|import\\(["'][^"']*${forbidden}\\.js["']\\)`);
      if (importPattern.test(content)) {
        violations.push(`${path.relative(REPO_ROOT, file).replace(/\\/g, "/")} imports ${forbidden}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test("nova-runtime reaches the sandbox container only through the catalog sandbox plugin", async () => {
  const files = (await listJavaScriptFiles(REPO_ROOT)).filter((file) => !/\.test\.js$/.test(file));
  const violations = [];
  for (const file of files) {
    const content = await fs.readFile(file, "utf8");
    if (/"exec",\s*(observerToolContainer|OBSERVER_TOOL_CONTAINER)\b/.test(content)) {
      violations.push(path.relative(REPO_ROOT, file).replace(/\\/g, "/"));
    }
  }
  assert.deepEqual(violations, [], "docker exec against the sandbox container outside the sandbox plugin");
});
