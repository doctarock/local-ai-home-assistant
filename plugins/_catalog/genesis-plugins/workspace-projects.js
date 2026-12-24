// Project folders inside the sandbox container, as Node scripts run through the sandbox
// plugin's "sandbox:exec-node" (from Nova's sandbox-workspace-service.js, same behaviour, minus
// its shell strings: paths travel as JSON, never through a shell).
//
//   listProjects({ root, markers, discover, genericNames })
//     -> { projects: [{ name, path, modifiedAt, explicitMarker, marker, meta, sourceName, importedAt }] }
//     A folder with a marker file is a project. With discover, so is an unmarked folder that
//     looks like one (a directive, planning files, README, package.json, source folders or
//     files), unless its name is generic ("src", "dist" ...) or malformed ("task-123...",
//     quotes, %-escapes).
//   summarizeProject({ projectPath, projectName })
//     -> { projectPath, projectName, hasReadme, hasPackageJson, hasTodo, hasSource, hasTests,
//          hasTodoMarkers, directories (first 20), files (relative, first 120) }
//   importProject({ projectPath, sourcePath, markerFile, meta })
//     -> { projectPath, markerPath, meta }; with sourcePath, that folder replaces projectPath
//   moveProject({ from, to })  -> { from, to }; fails when `to` exists
//   copyProject({ from, to })  -> { from, to }; `to` is replaced by a copy of `from`'s contents
//
// Moves fall back to copy-and-delete across mounts (the output folder is a bind mount).

const READ_STDIN = `
async function readPayload() {
  return JSON.parse(await new Promise((resolve, reject) => {
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => resolve(input || "{}"));
    process.stdin.on("error", reject);
  }));
}
function fail(error) {
  console.error(JSON.stringify({ message: error && error.message ? error.message : String(error), code: error && error.code || "" }));
  process.exit(1);
}
async function exists(target) {
  try { await fs.access(target); return true; } catch { return false; }
}
async function movePath(from, to) {
  await fs.mkdir(path.posix.dirname(to), { recursive: true });
  try {
    await fs.rename(from, to);
  } catch (error) {
    if (error && error.code !== "EXDEV") throw error;
    await fs.cp(from, to, { recursive: true, errorOnExist: true, force: false });
    await fs.rm(from, { recursive: true, force: true });
  }
}
`;

const LIST_SCRIPT = `
const fs = require("fs/promises");
const path = require("path");
${READ_STDIN}
function looksMalformedProjectName(name) {
  const text = String(name || "").trim();
  if (!text || !/[a-z0-9]/i.test(text)) return true;
  if (/["'\`]/.test(text)) return true;
  if (/^task-\\d{10,}$/i.test(text)) return true;
  if (/%[0-9a-f]{2}/i.test(text)) return true;
  return false;
}
async function readMarker(fullPath, markers) {
  for (const marker of markers) {
    let raw;
    try { raw = await fs.readFile(path.posix.join(fullPath, marker), "utf8"); } catch { continue; }
    let meta = null;
    try {
      const parsed = JSON.parse(String(raw || "{}"));
      meta = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch { meta = null; }
    return { marker, meta };
  }
  return null;
}
async function looksLikeProject(fullPath) {
  const entries = (await fs.readdir(fullPath, { withFileTypes: true }).catch(() => []))
    .filter((entry) => !String(entry.name || "").startsWith("."));
  const names = new Set(entries.map((entry) => String(entry.name || "").trim().toLowerCase()));
  if (names.has("directive.md") || names.has("project-todo.md") || names.has("project-role-tasks.md")) return true;
  if (names.has("readme.md") || names.has("package.json")) return true;
  if (entries.some((entry) => entry.isDirectory() && /^(src|app|lib|server|api|assets|includes|observer-input|manuscript|chapters?)$/i.test(entry.name))) return true;
  if (entries.some((entry) => entry.isFile() && /\\.(js|jsx|ts|tsx|mjs|cjs|php|py|java|go|rs|c|cpp|cs|html|css|scss|sass|md|txt|json|ya?ml)$/i.test(entry.name))) return true;
  return entries.length > 0;
}
function importedAtOf(meta) {
  const value = meta && meta.importedAt;
  if (typeof value === "number" && value > 0) return value;
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : null;
}
async function main() {
  const payload = await readPayload();
  const root = payload.root;
  const markers = Array.isArray(payload.markers) ? payload.markers : [];
  const generic = new Set((payload.genericNames || []).map((name) => String(name).toLowerCase()));
  let entries = [];
  try { entries = await fs.readdir(root, { withFileTypes: true }); } catch { entries = []; }
  const projects = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    if (payload.discover && looksMalformedProjectName(entry.name)) continue;
    const fullPath = path.posix.join(root, entry.name);
    const found = await readMarker(fullPath, markers);
    if (!found) {
      if (!payload.discover || generic.has(entry.name.toLowerCase())) continue;
      if (!(await looksLikeProject(fullPath))) continue;
    }
    const stat = await fs.stat(fullPath);
    projects.push({
      name: entry.name,
      path: fullPath,
      modifiedAt: Number(stat.mtimeMs || 0),
      explicitMarker: Boolean(found),
      marker: found ? found.marker : "",
      meta: found ? found.meta : null,
      sourceName: String((found && found.meta && found.meta.sourceName) || "").trim(),
      importedAt: found ? importedAtOf(found.meta) : null
    });
  }
  process.stdout.write(JSON.stringify({ projects }));
}
main().catch(fail);
`;

const SUMMARY_SCRIPT = `
const fs = require("fs/promises");
const path = require("path");
${READ_STDIN}
async function walk(root, depth, files, summary) {
  if (depth > 3 || files.length >= 120) return;
  const entries = await fs.readdir(root, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (files.length >= 120) break;
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "dist" || entry.name === "build") continue;
    const full = path.posix.join(root, entry.name);
    if (entry.isDirectory()) {
      summary.directories.push(path.posix.relative(summary.projectPath, full));
      await walk(full, depth + 1, files, summary);
      continue;
    }
    if (!entry.isFile()) continue;
    const rel = path.posix.relative(summary.projectPath, full);
    files.push(rel);
    const lower = rel.toLowerCase();
    if (/(^|\\/)readme\\.md$/.test(lower)) summary.hasReadme = true;
    if (/(^|\\/)package\\.json$/.test(lower)) summary.hasPackageJson = true;
    if (/(^|\\/)project-todo\\.md$/.test(lower)) summary.hasTodo = true;
    if (/(^|\\/)(src|app|lib)\\//.test(lower)) summary.hasSource = true;
    if (/(^|\\/)(test|tests|__tests__)\\//.test(lower) || /\\.test\\./.test(lower) || /\\.spec\\./.test(lower)) summary.hasTests = true;
    if (/todo|fixme/i.test(lower)) summary.hasTodoMarkers = true;
  }
}
async function main() {
  const payload = await readPayload();
  const summary = {
    projectPath: payload.projectPath,
    projectName: payload.projectName,
    hasReadme: false,
    hasPackageJson: false,
    hasTodo: false,
    hasSource: false,
    hasTests: false,
    hasTodoMarkers: false,
    directories: []
  };
  const files = [];
  await walk(payload.projectPath, 0, files, summary);
  process.stdout.write(JSON.stringify({ ...summary, directories: summary.directories.slice(0, 20), files }));
}
main().catch(fail);
`;

const IMPORT_SCRIPT = `
const fs = require("fs/promises");
const path = require("path");
${READ_STDIN}
async function main() {
  const payload = await readPayload();
  if (payload.sourcePath) {
    const stat = await fs.stat(payload.sourcePath).catch(() => null);
    if (!stat || !stat.isDirectory()) throw Object.assign(new Error("no project folder at " + payload.sourcePath), { code: "ENOENT" });
    await fs.rm(payload.projectPath, { recursive: true, force: true });
    await movePath(payload.sourcePath, payload.projectPath);
  } else {
    await fs.mkdir(payload.projectPath, { recursive: true });
  }
  const markerPath = path.posix.join(payload.projectPath, payload.markerFile);
  await fs.writeFile(markerPath, JSON.stringify(payload.meta, null, 2) + "\\n", "utf8");
  process.stdout.write(JSON.stringify({ projectPath: payload.projectPath, markerPath, meta: payload.meta }));
}
main().catch(fail);
`;

const MOVE_SCRIPT = `
const fs = require("fs/promises");
const path = require("path");
${READ_STDIN}
async function main() {
  const payload = await readPayload();
  if (await exists(payload.to)) throw Object.assign(new Error("target already exists: " + payload.to), { code: "EEXIST" });
  await movePath(payload.from, payload.to);
  process.stdout.write(JSON.stringify({ from: payload.from, to: payload.to }));
}
main().catch(fail);
`;

const COPY_SCRIPT = `
const fs = require("fs/promises");
const path = require("path");
${READ_STDIN}
async function main() {
  const payload = await readPayload();
  const stat = await fs.stat(payload.from).catch(() => null);
  if (!stat || !stat.isDirectory()) throw Object.assign(new Error("no project folder at " + payload.from), { code: "ENOENT" });
  await fs.rm(payload.to, { recursive: true, force: true });
  await fs.mkdir(payload.to, { recursive: true });
  await fs.cp(payload.from, payload.to, { recursive: true });
  process.stdout.write(JSON.stringify({ from: payload.from, to: payload.to }));
}
main().catch(fail);
`;

const clampTimeout = (value, fallback) => Math.max(1000, Math.min(Number(value || fallback), 300000));
const posixPath = (value = "") => {
  const text = String(value || "").trim().replace(/\/+$/, "");
  if (!text.startsWith("/")) throw new Error(`an absolute container path is required (got "${value}")`);
  if (text.split("/").includes("..")) throw new Error(`".." is not allowed in project paths (got "${value}")`);
  return text;
};

export function createProjectOps({ execNode }) {
  return {
    listProjects({ root, markers = [], discover = false, genericNames = [], timeoutMs } = {}) {
      return execNode(LIST_SCRIPT, { root: posixPath(root), markers, discover: Boolean(discover), genericNames }, clampTimeout(timeoutMs, 30000));
    },
    summarizeProject({ projectPath, projectName = "", timeoutMs } = {}) {
      return execNode(SUMMARY_SCRIPT, { projectPath: posixPath(projectPath), projectName: String(projectName || "") }, clampTimeout(timeoutMs, 60000));
    },
    importProject({ projectPath, sourcePath = "", markerFile, meta = {}, timeoutMs } = {}) {
      return execNode(IMPORT_SCRIPT, {
        projectPath: posixPath(projectPath),
        sourcePath: sourcePath ? posixPath(sourcePath) : "",
        markerFile,
        meta
      }, clampTimeout(timeoutMs, 120000));
    },
    moveProject({ from, to, timeoutMs } = {}) {
      return execNode(MOVE_SCRIPT, { from: posixPath(from), to: posixPath(to) }, clampTimeout(timeoutMs, 120000));
    },
    copyProject({ from, to, timeoutMs } = {}) {
      return execNode(COPY_SCRIPT, { from: posixPath(from), to: posixPath(to) }, clampTimeout(timeoutMs, 120000));
    }
  };
}
