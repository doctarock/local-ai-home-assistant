// Ported from genesis-core's server/observer-sandbox-service.js, sandbox-io-service.js
// and sandbox-state-store.js. Those three modules together implemented Nova/Observer's
// "run stuff inside an isolated Docker container" primitive: verify/create a long-running
// container, exec Node scripts inside it over `docker exec -i ... node -e`, and run shell
// commands / read+write files through that same channel.
//
// This plugin collapses them into one generic primitive with no Nova-specific coupling:
//   - no "promptWorkspaceRoot" host-mirroring concept (sandbox-state-store.js's dual
//     host-fs-or-container routing was Nova-specific; this plugin's read/write/list
//     capabilities always operate inside the container)
//   - no hardcoded "nova" user, ".observer-sandbox"-style volume name, or Nova image name;
//     all of that is now configuration persisted via api.data with generic defaults
//   - the container's directory bootstrap (memory/, projects/, skills/, etc.) was Nova
//     product structure and is NOT ported; this plugin only guarantees the configured
//     workspace/state/input/output roots exist
//
// The semantic-output-compression logic (output-semantic-compression.js) is ported
// faithfully and unmodified in behavior to ./sandbox-output-compression.js, and applied
// to "sandbox:run-shell" output the same way sandbox-io-service.js's runGatewayShell did.
//
// 0.3.0 (from Nova's sandbox service and state store):
//  - ensureContainer returns straight away when the container is running and matches the
//    config; the volume bootstrap (a `docker run --rm`) only runs to create or restart it.
//    Concurrent calls share one check. (0.2.0 bootstrapped before every exec.)
//  - layout options: workspaceVolume "" keeps the workspace inside the state volume (no
//    separate volume); bootstrapDirs are created at bootstrap (relative to the workspace root,
//    or absolute); a container with a mount at any rejectMountDestinations path is recreated.
//  - file operations inside the container: sandbox:read-file-buffer (base64), append-file,
//    mkdir, stat, readdir, rm, rename, exists. Failures carry the Node error code (ENOENT ...).
//  - sandbox:status, sandbox:config, sandbox:config:save (merges into the stored config).
// Verified against Docker Desktop with Nova's container (nova-safe image, user nova).

import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { compressShellResult } from "./sandbox-output-compression.js";

const DEFAULT_CONFIG = {
  image: "node:20-alpine",
  containerName: "genesis-sandbox",
  stateVolume: "genesis-sandbox-state",
  // The official node:20-alpine image includes the node user.
  runtimeUser: "node",
  containerStateRoot: "/home/node/state",
  containerWorkspaceRoot: "/workspace",
  containerInputRoot: "/home/node/input",
  containerOutputRoot: "/home/node/output",
  workspaceVolume: "genesis-sandbox-workspace",
  // Host bind-mount roots. Left blank in stored config; resolved against os.tmpdir()
  // at runtime if not explicitly set (see resolveHostRoots()).
  inputHostRoot: "",
  outputHostRoot: "",
  memoryLimit: "2g",
  cpuLimit: "2.0",
  pidsLimit: 200,
  // Extra directories created by the bootstrap (relative to containerWorkspaceRoot, or absolute).
  bootstrapDirs: [],
  // A container with a mount at one of these paths does not match and is recreated.
  rejectMountDestinations: []
};

function shellQuote(value = "") {
  return `'${String(value).replace(/'/g, `'"'"'`)}'`;
}

const MANIFEST = {
  schemaVersion: 1,
  startupPriority: 100,
  permissions: {
    routes: true,
    uiPanels: false,
    data: true,
    capabilities: [
      "sandbox:ensure-container",
      "sandbox:paths",
      "sandbox:exec-node",
      "sandbox:run-shell",
      "sandbox:read-file",
      "sandbox:write-file",
      "sandbox:list-files",
      "sandbox:read-file-buffer",
      "sandbox:append-file",
      "sandbox:mkdir",
      "sandbox:stat",
      "sandbox:readdir",
      "sandbox:rm",
      "sandbox:rename",
      "sandbox:exists",
      "sandbox:status",
      "sandbox:config",
      "sandbox:config:save"
    ],
    hooks: [],
    runtimeContext: [],
    tools: []
  },
  compatibility: { coreApiMin: "1.0.0", coreApiMax: "" },
  dependencies: { requiredCapabilities: [], optionalCapabilities: [] },
  security: { isolation: "inprocess" }
};

// ============================================================================
// Process execution helper (child_process.spawn wrapper matching the shape the
// original service expected from its injected `runCommand`: { code, stdout, stderr })
// ============================================================================

function runCommand(command, args = [], { input, timeoutMs = 30000 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const child = spawn(command, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    let timer = null;

    function finish(result) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    }

    child.stdout?.on("data", (chunk) => { stdout += chunk.toString("utf8"); });
    child.stderr?.on("data", (chunk) => { stderr += chunk.toString("utf8"); });

    child.on("error", (error) => {
      finish({ code: -1, stdout, stderr: stderr || String(error?.message || error) });
    });

    child.on("close", (code) => {
      finish({ code: Number.isFinite(code) ? code : -1, stdout, stderr });
    });

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        try { child.kill("SIGKILL"); } catch { /* ignore */ }
        finish({ code: -1, stdout, stderr: stderr || `command timed out after ${timeoutMs}ms` });
      }, timeoutMs);
    }

    if (input !== undefined && input !== null) {
      child.stdin.write(String(input));
    }
    child.stdin.end();
  });
}

// ============================================================================
// Container-side Node script templates. Each script reads a JSON payload from
// stdin and writes a JSON result to stdout — same convention the original
// sandbox-io-service.js / sandbox-state-store.js scripts used.
// ============================================================================

const STDIN_JSON_PRELUDE = `
const readStdinJson = () => new Promise((resolve, reject) => {
  let input = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => { input += chunk; });
  process.stdin.on("end", () => resolve(input || "{}"));
  process.stdin.on("error", reject);
});
`;

function scriptListFiles() {
  return `
const fs = require("fs/promises");
const path = require("path");
${STDIN_JSON_PRELUDE}
function shouldHideEntry(entryName) {
  return [".git", ".gitignore", ".gitattributes", ".gitmodules"].includes(entryName);
}
async function main() {
  const payload = JSON.parse(await readStdinJson());
  const entries = [];
  async function walk(currentPath, depth = 0) {
    const stat = await fs.stat(currentPath);
    const entryName = path.posix.basename(currentPath);
    if (depth > 0 && shouldHideEntry(entryName)) return;
    entries.push({ type: stat.isDirectory() ? "dir" : "file", path: currentPath, name: entryName });
    if (!stat.isDirectory() || depth >= (payload.maxDepth || 3)) return;
    const children = await fs.readdir(currentPath);
    for (const child of children.sort()) {
      await walk(path.posix.join(currentPath, child), depth + 1);
    }
  }
  await walk(payload.rootPath);
  process.stdout.write(JSON.stringify({ entries }));
}
main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
`;
}

function scriptReadFile() {
  return `
const fs = require("fs/promises");
${STDIN_JSON_PRELUDE}
async function main() {
  const payload = JSON.parse(await readStdinJson());
  const content = await fs.readFile(payload.filePath, "utf8");
  process.stdout.write(JSON.stringify({ content }));
}
main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
`;
}

function scriptWriteFile() {
  return `
const fs = require("fs/promises");
const path = require("path");
${STDIN_JSON_PRELUDE}
async function main() {
  const payload = JSON.parse(await readStdinJson());
  await fs.mkdir(path.posix.dirname(payload.filePath), { recursive: true });
  await fs.writeFile(payload.filePath, String(payload.content || ""), "utf8");
  process.stdout.write(JSON.stringify({ ok: true }));
}
main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
`;
}

function scriptReadFileBuffer() {
  return `
const fs = require("fs/promises");
${STDIN_JSON_PRELUDE}
async function main() {
  const payload = JSON.parse(await readStdinJson());
  const stats = await fs.stat(payload.filePath);
  if (payload.maxBytes && stats.size > payload.maxBytes) {
    const error = new Error("file is larger than " + payload.maxBytes + " bytes");
    error.code = "EFBIG";
    throw error;
  }
  const bytes = await fs.readFile(payload.filePath);
  process.stdout.write(JSON.stringify({ path: payload.filePath, size: stats.size, contentBase64: bytes.toString("base64") }));
}
main().catch((error) => {
  console.error(JSON.stringify({ message: error && error.message ? error.message : String(error), code: error && error.code || "" }));
  process.exit(1);
});
`;
}

// One script for the small file operations; payload.op picks the operation.
function scriptFsOp() {
  return `
const fs = require("fs/promises");
const path = require("path");
${STDIN_JSON_PRELUDE}
async function main() {
  const p = JSON.parse(await readStdinJson());
  let result = { ok: true };
  if (p.op === "append") {
    await fs.mkdir(path.posix.dirname(p.filePath), { recursive: true });
    await fs.appendFile(p.filePath, String(p.content || ""), "utf8");
  } else if (p.op === "mkdir") {
    await fs.mkdir(p.filePath, { recursive: true });
  } else if (p.op === "stat") {
    const s = await fs.stat(p.filePath);
    result = { isFile: s.isFile(), isDirectory: s.isDirectory(), size: Number(s.size || 0), mtimeMs: Number(s.mtimeMs || 0) };
  } else if (p.op === "readdir") {
    const entries = await fs.readdir(p.filePath, { withFileTypes: true });
    result = { entries: entries.map((e) => ({ name: e.name, type: e.isDirectory() ? "dir" : e.isFile() ? "file" : "other" })) };
  } else if (p.op === "rm") {
    await fs.rm(p.filePath, { recursive: p.recursive === true, force: p.force === true });
  } else if (p.op === "rename") {
    await fs.mkdir(path.posix.dirname(p.newPath), { recursive: true });
    await fs.rename(p.filePath, p.newPath);
  } else if (p.op === "exists") {
    result = { exists: await fs.access(p.filePath).then(() => true, () => false) };
  } else {
    throw new Error("unknown file operation: " + p.op);
  }
  process.stdout.write(JSON.stringify(result));
}
main().catch((error) => {
  console.error(JSON.stringify({ message: error && error.message ? error.message : String(error), code: error && error.code || "" }));
  process.exit(1);
});
`;
}

// A container script's failure: stderr is either plain text or { message, code }.
function containerError(stderr = "", exitCode = -1) {
  const text = String(stderr || "").trim();
  try {
    const parsed = JSON.parse(text.split("\n").pop());
    if (parsed && typeof parsed.message === "string") {
      const error = new Error(parsed.message);
      if (parsed.code) error.code = parsed.code;
      return error;
    }
  } catch {
    // plain text
  }
  return new Error(text || `container command failed with exit code ${exitCode}`);
}

// ============================================================================
// Plugin
// ============================================================================

export default function createSandboxPlugin() {
  let api = null;

  function normalizeDockerComparePath(value = "") {
    return path.resolve(String(value || "")).replaceAll("\\", "/").toLowerCase();
  }

  async function loadConfig() {
    const stored = await api.data.readJson("config", null);
    if (stored?.image === "node:20-alpine" && stored.runtimeUser === "genesis" &&
        stored.containerStateRoot === "/home/genesis/state" &&
        stored.containerWorkspaceRoot === "/home/genesis/workspace" &&
        stored.containerInputRoot === "/home/genesis/input" &&
        stored.containerOutputRoot === "/home/genesis/output") {
      const migrated = { ...stored, runtimeUser: DEFAULT_CONFIG.runtimeUser,
        containerStateRoot: DEFAULT_CONFIG.containerStateRoot,
        containerWorkspaceRoot: DEFAULT_CONFIG.containerWorkspaceRoot,
        containerInputRoot: DEFAULT_CONFIG.containerInputRoot,
        containerOutputRoot: DEFAULT_CONFIG.containerOutputRoot,
        workspaceVolume: DEFAULT_CONFIG.workspaceVolume };
      await api.data.writeJson("config", migrated);
      return { ...DEFAULT_CONFIG, ...migrated };
    }
    return { ...DEFAULT_CONFIG, ...(stored || {}) };
  }

  async function saveConfig(nextConfig = {}) {
    const merged = { ...DEFAULT_CONFIG, ...nextConfig };
    await api.data.writeJson("config", merged);
    return merged;
  }

  // Merges into the stored config (a host setting its container layout).
  async function patchConfig(patch = {}) {
    const current = await loadConfig();
    const next = { ...current };
    for (const [key, value] of Object.entries(patch && typeof patch === "object" ? patch : {})) {
      if (!(key in DEFAULT_CONFIG)) continue;
      next[key] = Array.isArray(DEFAULT_CONFIG[key])
        ? (Array.isArray(value) ? value.map((entry) => String(entry || "").trim()).filter(Boolean) : current[key])
        : typeof DEFAULT_CONFIG[key] === "number" ? Number(value) || current[key] : String(value ?? "").trim();
    }
    return saveConfig(next);
  }

  function bootstrapDirPaths(config) {
    return (Array.isArray(config.bootstrapDirs) ? config.bootstrapDirs : [])
      .map((dir) => String(dir || "").trim())
      .filter(Boolean)
      .map((dir) => (dir.startsWith("/") ? dir : path.posix.join(config.containerWorkspaceRoot, dir)));
  }

  function volumeArgs(config) {
    return [
      "-v", `${config.stateVolume}:${config.containerStateRoot}`,
      ...(config.workspaceVolume ? ["-v", `${config.workspaceVolume}:${config.containerWorkspaceRoot}`] : [])
    ];
  }

  function resolveHostRoots(config) {
    const base = path.join(os.tmpdir(), "genesis-sandbox");
    return {
      inputHostRoot: String(config.inputHostRoot || "").trim() || path.join(base, "input"),
      outputHostRoot: String(config.outputHostRoot || "").trim() || path.join(base, "output")
    };
  }

  function buildExpectedMounts(config) {
    const { inputHostRoot, outputHostRoot } = resolveHostRoots(config);
    return [
      { type: "volume", name: config.stateVolume, destination: config.containerStateRoot, rw: true },
      ...(config.workspaceVolume ? [{ type: "volume", name: config.workspaceVolume, destination: config.containerWorkspaceRoot, rw: true }] : []),
      { type: "bind", source: inputHostRoot, destination: config.containerInputRoot, rw: true },
      { type: "bind", source: outputHostRoot, destination: config.containerOutputRoot, rw: true }
    ];
  }

  async function inspectContainerDetails(config) {
    const result = await runCommand("docker", ["inspect", config.containerName], { timeoutMs: 10000 });
    if (result.code !== 0) return null;
    try {
      const parsed = JSON.parse(result.stdout || "[]");
      return parsed[0] || null;
    } catch {
      return null;
    }
  }

  function containerMatchesConfig(details, config) {
    if (!details) return false;
    if (String(details?.Config?.Image || "").trim() !== config.image) return false;
    if (String(details?.Config?.WorkingDir || "").trim() !== config.containerWorkspaceRoot) return false;
    if (String(details?.Config?.User || "").trim() !== config.runtimeUser) return false;
    const mounts = Array.isArray(details?.Mounts) ? details.Mounts : [];
    const expectedMounts = buildExpectedMounts(config);
    for (const expected of expectedMounts) {
      const match = mounts.find((mount) => {
        if (String(mount?.Type || "").trim() !== expected.type) return false;
        if (String(mount?.Destination || "").trim() !== expected.destination) return false;
        if (Boolean(mount?.RW) !== Boolean(expected.rw)) return false;
        if (expected.type === "volume") return String(mount?.Name || "").trim() === expected.name;
        return true;
      });
      if (!match) return false;
    }
    const rejected = new Set(Array.isArray(config.rejectMountDestinations) ? config.rejectMountDestinations : []);
    return !mounts.some((mount) => rejected.has(String(mount?.Destination || "").trim()));
  }

  function buildStateBootstrapScript(config) {
    const user = shellQuote(`${config.runtimeUser}:${config.runtimeUser}`);
    return [
      `mkdir -p ${shellQuote(config.containerStateRoot)}`,
      `mkdir -p ${shellQuote(config.containerWorkspaceRoot)}`,
      ...bootstrapDirPaths(config).map((dir) => `mkdir -p ${shellQuote(dir)}`),
      `chown -R ${user} ${shellQuote(config.containerStateRoot)} ${shellQuote(config.containerWorkspaceRoot)}`
    ].join(" && ");
  }

  async function bootstrapStateVolume(config) {
    const result = await runCommand("docker", [
      "run", "--rm", "--user", "0",
      ...volumeArgs(config),
      config.image,
      "sh", "-lc", buildStateBootstrapScript(config)
    ], { timeoutMs: 30000 });
    if (result.code !== 0) {
      throw new Error(result.stderr || "failed to prepare sandbox state volume");
    }
  }

  async function ensureHostRoots(config) {
    if (!api.__fs) return;
    const { inputHostRoot, outputHostRoot } = resolveHostRoots(config);
    await api.__fs.mkdir(inputHostRoot, { recursive: true }).catch(() => {});
    await api.__fs.mkdir(outputHostRoot, { recursive: true }).catch(() => {});
  }

  let ensureInFlight = null;

  // Every exec comes through here, often several at once; one check runs and the rest wait for it.
  async function ensureContainer() {
    if (!ensureInFlight) {
      ensureInFlight = ensureContainerOnce().finally(() => { ensureInFlight = null; });
    }
    return ensureInFlight;
  }

  async function ensureContainerOnce() {
    const config = await loadConfig();
    const current = await inspectContainerDetails(config);
    if (current?.State?.Running && containerMatchesConfig(current, config)) {
      return { containerName: config.containerName, status: "running", created: false };
    }
    await ensureHostRoots(config);
    await bootstrapStateVolume(config);

    const details = await inspectContainerDetails(config);
    if (details && containerMatchesConfig(details, config)) {
      if (details?.State?.Running) {
        return { containerName: config.containerName, status: "running", created: false };
      }
      const started = await runCommand("docker", ["start", config.containerName], { timeoutMs: 15000 });
      if (started.code === 0) {
        return { containerName: config.containerName, status: "started", created: false };
      }
    }
    if (details) {
      await runCommand("docker", ["rm", "-f", config.containerName], { timeoutMs: 15000 });
    }
    const { inputHostRoot, outputHostRoot } = resolveHostRoots(config);
    const dockerArgs = [
      "run", "-d",
      "--name", config.containerName,
      "--read-only",
      "--cap-drop", "ALL",
      "--security-opt", "no-new-privileges",
      "--pids-limit", String(config.pidsLimit),
      "--memory", String(config.memoryLimit),
      "--cpus", String(config.cpuLimit),
      "--user", config.runtimeUser,
      "--tmpfs", "/tmp",
      "-w", config.containerWorkspaceRoot,
      ...volumeArgs(config),
      "-v", `${inputHostRoot}:${config.containerInputRoot}`,
      "-v", `${outputHostRoot}:${config.containerOutputRoot}`,
      config.image,
      "sh", "-lc", `mkdir -p '${config.containerWorkspaceRoot}' && sleep infinity`
    ];
    const created = await runCommand("docker", dockerArgs, { timeoutMs: 30000 });
    if (created.code !== 0) {
      throw new Error(created.stderr || "failed to start sandbox container");
    }
    return { containerName: config.containerName, status: "created", created: true };
  }

  async function execNode(script, payload = {}, { timeoutMs = 60000 } = {}) {
    const config = await loadConfig();
    await ensureContainer();
    const result = await runCommand("docker", [
      "exec", "-i", config.containerName, "node", "-e", script
    ], { input: JSON.stringify(payload || {}), timeoutMs });
    if (result.code !== 0) {
      throw containerError(result.stderr, result.code);
    }
    try {
      return JSON.parse(result.stdout || "{}");
    } catch {
      throw new Error("failed to parse container tool response");
    }
  }

  async function runShell(command, { timeoutMs = 60000, expectation = "", minDensity = 50 } = {}) {
    const config = await loadConfig();
    await ensureContainer();
    const result = await runCommand("docker", [
      "exec", "-i", config.containerName, "sh", "-lc", command
    ], { timeoutMs });

    const compressed = await compressShellResult(result, command, {
      expectation: expectation || "execute sandbox shell command",
      minDensity,
      stripRaw: false
    });

    return {
      code: result.code,
      stdout: result.stdout,
      stderr: result.stderr,
      semantic: compressed.semantic,
      modelFormat: compressed.modelFormat,
      validation: compressed.validation,
      metadata: compressed.metadata
    };
  }

  async function readFile(filePath) {
    const result = await execNode(scriptReadFile(), { filePath }, { timeoutMs: 30000 });
    return String(result.content || "");
  }

  async function writeFile(filePath, content) {
    await execNode(scriptWriteFile(), { filePath, content: String(content || "") }, { timeoutMs: 30000 });
    return { ok: true, filePath };
  }

  async function listFiles(rootPath, { maxDepth = 3 } = {}) {
    const result = await execNode(scriptListFiles(), { rootPath, maxDepth }, { timeoutMs: 30000 });
    return Array.isArray(result.entries) ? result.entries : [];
  }

  async function readFileBuffer(filePath, { maxBytes = 0 } = {}) {
    return execNode(scriptReadFileBuffer(), { filePath, maxBytes: Number(maxBytes) || 0 }, { timeoutMs: 30000 });
  }

  async function fsOp(op, args = {}) {
    if (!args.filePath) throw new Error("filePath is required");
    if (op === "rename" && !args.newPath) throw new Error("newPath is required");
    return execNode(scriptFsOp(), { ...args, op }, { timeoutMs: 30000 });
  }

  async function getStatus() {
    const config = await loadConfig();
    const details = await inspectContainerDetails(config).catch(() => null);
    return {
      containerName: config.containerName,
      image: config.image,
      exists: Boolean(details),
      running: Boolean(details?.State?.Running),
      matchesConfig: containerMatchesConfig(details, config),
      config: {
        ...config,
        ...resolveHostRoots(config)
      }
    };
  }

  return {
    id: "sandbox",
    name: "Sandbox",
    version: "0.3.0",
    description: "Run commands and read/write files inside an isolated, resource-limited Docker container, with semantic compression applied to shell output.",
    manifest: MANIFEST,

    async init(pluginApi) {
      api = pluginApi;
      // fs is not part of the plugin API surface; use node:fs/promises directly for
      // host-side directory bootstrap (bind-mount roots), scoped under a private field
      // so ensureHostRoots() has a single place to no-op if it's ever unavailable.
      const { default: fsPromises } = await import("node:fs/promises");
      api.__fs = fsPromises;

      api.provideCapability("sandbox:ensure-container", async () => ensureContainer());
      api.provideCapability("sandbox:paths", async () => {
        const config = await loadConfig();
        const host = resolveHostRoots(config);
        return { workspace: config.containerWorkspaceRoot, input: config.containerInputRoot,
          output: config.containerOutputRoot, inputHostRoot: host.inputHostRoot,
          outputHostRoot: host.outputHostRoot };
      });
      api.provideCapability("sandbox:exec-node", async ({ script, payload, timeoutMs } = {}) => {
        if (!script) throw new Error("script is required");
        return execNode(script, payload || {}, { timeoutMs });
      });
      api.provideCapability("sandbox:run-shell", async ({ command, timeoutMs, expectation, minDensity } = {}) => {
        if (!command) throw new Error("command is required");
        return runShell(command, { timeoutMs, expectation, minDensity });
      });
      api.provideCapability("sandbox:read-file", async ({ filePath } = {}) => {
        if (!filePath) throw new Error("filePath is required");
        return { content: await readFile(filePath) };
      });
      api.provideCapability("sandbox:write-file", async ({ filePath, content } = {}) => {
        if (!filePath) throw new Error("filePath is required");
        return writeFile(filePath, content);
      });
      api.provideCapability("sandbox:list-files", async ({ rootPath, maxDepth } = {}) => {
        if (!rootPath) throw new Error("rootPath is required");
        return { entries: await listFiles(rootPath, { maxDepth }) };
      });
      api.provideCapability("sandbox:read-file-buffer", async ({ filePath, maxBytes } = {}) => {
        if (!filePath) throw new Error("filePath is required");
        return readFileBuffer(filePath, { maxBytes });
      });
      api.provideCapability("sandbox:append-file", async ({ filePath, content } = {}) => fsOp("append", { filePath, content: String(content ?? "") }));
      api.provideCapability("sandbox:mkdir", async ({ filePath, dirPath } = {}) => fsOp("mkdir", { filePath: filePath || dirPath }));
      api.provideCapability("sandbox:stat", async ({ filePath } = {}) => fsOp("stat", { filePath }));
      api.provideCapability("sandbox:readdir", async ({ filePath, dirPath } = {}) => fsOp("readdir", { filePath: filePath || dirPath }));
      api.provideCapability("sandbox:rm", async ({ filePath, recursive, force } = {}) => fsOp("rm", { filePath, recursive: recursive === true, force: force === true }));
      api.provideCapability("sandbox:rename", async ({ filePath, oldPath, newPath } = {}) => fsOp("rename", { filePath: filePath || oldPath, newPath }));
      api.provideCapability("sandbox:exists", async ({ filePath } = {}) => fsOp("exists", { filePath }));
      api.provideCapability("sandbox:status", async () => getStatus());
      api.provideCapability("sandbox:config", async () => loadConfig());
      api.provideCapability("sandbox:config:save", async (patch = {}) => patchConfig(patch));
    },

    async registerRoutes({ app }) {
      app.get("/api/sandbox/status", async (_req, res) => {
        try {
          res.json({ ok: true, ...(await getStatus()) });
        } catch (err) {
          res.status(500).json({ ok: false, error: String(err?.message || err || "failed to get sandbox status") });
        }
      });

      app.get("/api/sandbox/config", async (_req, res) => {
        try {
          res.json({ ok: true, config: await loadConfig() });
        } catch (err) {
          res.status(500).json({ ok: false, error: String(err?.message || err || "failed to read sandbox config") });
        }
      });

      app.post("/api/sandbox/config", async (req, res) => {
        try {
          res.json({ ok: true, config: await saveConfig(req.body || {}) });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to update sandbox config") });
        }
      });

      app.post("/api/sandbox/ensure", async (_req, res) => {
        try {
          res.json({ ok: true, ...(await ensureContainer()) });
        } catch (err) {
          res.status(500).json({ ok: false, error: String(err?.message || err || "failed to ensure sandbox container") });
        }
      });

      // Ad-hoc debugging endpoint: run a shell command (default) or a raw Node script
      // inside the sandbox container and return its (compressed, for shell) output.
      app.post("/api/sandbox/exec", async (req, res) => {
        try {
          const body = req.body || {};
          if (body.script) {
            const result = await execNode(String(body.script), body.payload || {}, { timeoutMs: body.timeoutMs });
            return res.json({ ok: true, result });
          }
          const command = String(body.command || "").trim();
          if (!command) {
            return res.status(400).json({ ok: false, error: "command or script is required" });
          }
          const result = await runShell(command, {
            timeoutMs: body.timeoutMs,
            expectation: body.expectation,
            minDensity: body.minDensity
          });
          res.json({ ok: true, ...result });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "sandbox exec failed") });
        }
      });
    }
  };
}
