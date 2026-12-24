#!/usr/bin/env node
// Installs the active profile's plugins from the Genesis plugin catalog into plugins/_catalog,
// the same way `genesis create` does (vendor/genesis-runtime/lib/plugin-catalog.js): each
// plugin's entry module, its local imports, and its public/vendor/packs folders.
//
// Nova's own plugins (plugins/nova-*) are not in the catalog and are skipped.
//
// Usage: node scripts/sync-plugins.mjs [--profile <id>] [--catalog <path>] [--force] [--dry-run]
//   --catalog  catalog root; default NOVA_PLUGIN_CATALOG, GENESIS_PLUGIN_CATALOG, or ../genesis-plugins
//   --force    overwrite files already installed (otherwise existing files are left alone)

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCatalogIndex,
  resolveInstallSet,
  measureInstallSet,
  copyInstallSet
} from "../vendor/genesis-runtime/lib/plugin-catalog.js"; // not in the package's exports map

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[key] = next;
      i++;
    } else {
      flags[key] = true;
    }
  }
  return flags;
}

async function readProfile(id) {
  const load = async (name) => JSON.parse(await fs.readFile(path.join(rootDir, "profiles", `${name}.json`), "utf8"));
  const base = await load("default");
  if (!id || id === "default") return base;
  const selected = await load(id);
  return { ...base, ...selected };
}

async function readPackageDependencies() {
  const pkg = JSON.parse(await fs.readFile(path.join(rootDir, "package.json"), "utf8"));
  return new Set(Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies }));
}

function packageNameOf(specifier) {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const catalogRoot = path.resolve(String(
    flags.catalog || process.env.NOVA_PLUGIN_CATALOG || process.env.GENESIS_PLUGIN_CATALOG || path.join(rootDir, "..", "genesis-plugins")
  ));
  const profile = await readProfile(String(flags.profile || process.env.GENESIS_PROFILE || "default"));
  const wanted = (profile.enabledPlugins || []).filter((id) => !String(id).startsWith("nova-"));
  const destRoot = path.join(rootDir, "plugins", "_catalog");

  console.log(`Catalog: ${catalogRoot}`);
  console.log(`Profile: ${profile.id} (${wanted.length} catalog plugin(s))`);
  const catalogIndex = await buildCatalogIndex({ catalogRoot, fs, pathModule: path });
  const declared = await readPackageDependencies();
  const missingDeps = new Map();
  let failed = 0;

  for (const id of wanted) {
    const set = await resolveInstallSet({ id, catalogIndex, fs, pathModule: path });
    if (!set.ok) {
      console.error(`  ✗ ${id}: ${set.reason}`);
      failed++;
      continue;
    }
    const bytes = await measureInstallSet({ ...set, fs });
    for (const spec of set.externalDeps) {
      const name = packageNameOf(spec);
      if (!/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name)) continue; // regex scan noise, not an import
      if (!declared.has(name)) missingDeps.set(name, [...(missingDeps.get(name) || []), id]);
    }
    for (const miss of set.unresolved) {
      console.warn(`    ! ${id}: unresolved import ${miss.specifier} in ${path.relative(catalogRoot, miss.from)}`);
    }
    if (flags["dry-run"]) {
      console.log(`  · ${id}: ${set.files.size + set.assetFiles.size} file(s), ${(bytes / 1024).toFixed(0)} KB`);
      continue;
    }
    const { copied, skipped } = await copyInstallSet({
      ...set, catalogRoot, destRoot, fs, pathModule: path, overwrite: Boolean(flags.force)
    });
    console.log(`  ✓ ${id}: ${copied.length} copied, ${skipped.length} unchanged (${(bytes / 1024).toFixed(0)} KB)`);
  }

  if (missingDeps.size) {
    console.warn("\nnpm packages imported by installed plugins but not in package.json:");
    for (const [name, users] of missingDeps) console.warn(`  ${name}  (${users.join(", ")})`);
  }
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
