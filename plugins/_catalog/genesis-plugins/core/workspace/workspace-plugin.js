// Extracted (simplified, not a mechanical port) from genesis-core's
// server/sandbox-workspace-service.js, observer-workspace-file-utils.js,
// observer-workspace-tracking.js, workspace-transaction-service.js, and
// workspace-transaction-composition.js.
//
// Depends on the sandbox plugin's capabilities ("sandbox:exec-node", "sandbox:read-file",
// "sandbox:write-file", "sandbox:list-files") for actual container filesystem access,
// rather than shelling out to Docker itself — this plugin owns "what is a project /
// what changed / is this edit safe", the sandbox plugin owns "how do I touch a file".
//
// The original project marker file was ".observer-project.json"; renamed here to
// ".genesis-project.json" — a deliberate breaking naming change from the Nova convention
// (existing Nova-workspace projects won't be auto-detected under the new name). Task/session
// identity threading (every transaction was keyed by Nova's taskId/sessionId) was replaced
// with a generic caller-supplied `ownerId` string, since Genesis core has no task concept of
// its own (that lives in the optional agent-runtime plugin, which may supply its task id as
// ownerId if it wants to, but workspace/transactions don't require one).
//
// 0.2.0 adds Nova's transaction engine (./workspace-transactions.js) as "workspace:txn:*":
// every sandbox write, edit and move an agent makes becomes a transaction record with a risk
// level, a read basis (a file changed since it was read fails as stale_context), a checkpoint,
// the applied diff and guarded rollback; high-risk changes wait for approval. External edits
// (an editor plugin) and external side effects (mail, calendar, browser) use the same records.
// Records and checkpoints are kept in this plugin's data folder; each change fires the
// "workspace:transaction-event" hook ({ type, taskId, transactionId, status, summary }).
// The plain text operations it uses are "workspace:write-text-file", "workspace:edit-text-file"
// and "workspace:move-path" (./workspace-container-files.js). The 0.1 propose/approve/apply/
// rollback-transaction capabilities (whole-file contents passed by the caller) are unchanged.

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createWorkspaceTransactionService } from "./workspace-transactions.js";
import { createContainerFileOps } from "./workspace-container-files.js";
import { createProjectOps } from "./workspace-projects.js";

const TXN_CAPABILITIES = [
  "workspace:txn:write-file", "workspace:txn:edit-file", "workspace:txn:move-path",
  "workspace:txn:propose-external-edit", "workspace:txn:propose-side-effect", "workspace:txn:complete-external",
  "workspace:txn:approve", "workspace:txn:reject", "workspace:txn:apply-approved", "workspace:txn:rollback",
  "workspace:txn:get", "workspace:txn:list", "workspace:txn:validate-read-basis",
  "workspace:write-text-file", "workspace:edit-text-file", "workspace:move-path"
];

const MANIFEST = {
  schemaVersion: 1,
  startupPriority: 140, // after sandbox-plugin, before agent-runtime
  permissions: {
    routes: true,
    uiPanels: false,
    data: true,
    capabilities: [
      "workspace:list-projects", "workspace:inspect-project", "workspace:import-project",
      "workspace:archive-project", "workspace:track-files",
      "workspace:summarize-project", "workspace:move-project", "workspace:copy-project",
      "workspace:propose-transaction", "workspace:approve-transaction",
      "workspace:apply-transaction", "workspace:rollback-transaction",
      ...TXN_CAPABILITIES
    ],
    hooks: [],
    runtimeContext: [],
    tools: []
  },
  compatibility: { coreApiMin: "1.0.0", coreApiMax: "" },
  dependencies: {
    requiredCapabilities: [],
    optionalCapabilities: ["sandbox:paths", "sandbox:exec-node", "sandbox:read-file", "sandbox:write-file", "sandbox:list-files", "sandbox:read-file-buffer", "sandbox:run-shell"]
  },
  security: { isolation: "inprocess" }
};

const PROJECT_MARKER_FILE = ".genesis-project.json";
// Projects are recognised by either marker: Genesis's own, or Nova's ".observer-project.json"
// (Nova and the catalog projects plugin write that one). New imports write Genesis's.
const PROJECT_MARKER_FILES = [PROJECT_MARKER_FILE, ".observer-project.json"];
// Folder names that are never projects on their own when discovering unmarked ones.
const GENERIC_PROJECT_NAMES = [
  "app", "apps", "assets", "build", "coverage", "dist", "docs", "lib", "logs", "node_modules", "output",
  "outputs", "packages", "public", "scripts", "src", "test", "tests", "tmp", "temp"
];
const HIGH_RISK_NAME_PATTERN = /(^|[\\/])\.env(\..+)?$|(^|[\\/])package(-lock)?\.json$|secret|credential|token|\.key$|\.pem$/i;

function sha256(content = "") {
  return crypto.createHash("sha256").update(String(content ?? "")).digest("hex");
}

function unifiedDiffPreview(before = "", after = "", context = 3) {
  const beforeLines = String(before ?? "").split("\n");
  const afterLines = String(after ?? "").split("\n");
  // A compact, dependency-free diff preview (not a full LCS diff) — good enough for an
  // approval UI to eyeball; not a replacement for a real diff library.
  const maxLines = Math.max(beforeLines.length, afterLines.length);
  const changes = [];
  for (let i = 0; i < maxLines; i += 1) {
    if (beforeLines[i] !== afterLines[i]) {
      changes.push({ line: i + 1, before: beforeLines[i] ?? null, after: afterLines[i] ?? null });
    }
  }
  return changes.slice(0, 200);
}

function classifyRisk(filePath = "") {
  if (HIGH_RISK_NAME_PATTERN.test(String(filePath || ""))) {
    return "high";
  }
  return "normal";
}

export default function createWorkspacePlugin() {
  let api = null;

  function requireSandboxCapability(name) {
    const handler = api.getCapability(name);
    if (typeof handler !== "function") {
      throw new Error(`"${name}" capability is not available — install the sandbox plugin`);
    }
    return handler;
  }

  // --- Projects (./workspace-projects.js; Node scripts through sandbox:exec-node) ---
  //   list-projects({ projectsRoot, discover })   -> { available, projects }
  //   inspect-project({ projectPath })              -> { projectPath, meta, files }
  //   summarize-project({ projectPath, projectName }) -> Nova's project summary (see workspace-projects.js)
  //   import-project({ projectPath, name, description, sourcePath, markerFile, meta })
  //     -> { ok, projectPath, meta }; sourcePath moves an incoming folder into place first;
  //        markerFile is one of the recognised marker names (Genesis's by default)
  //   archive-project({ projectPath, archiveRoot, name }) -> { ok, archivedTo }
  //   move-project({ from, to }) / copy-project({ from, to }) -> { from, to }

  let projectOps = null;
  function projects() {
    if (!projectOps) {
      projectOps = createProjectOps({
        execNode: (script, payload, timeoutMs) => requireSandboxCapability("sandbox:exec-node")({ script, payload, timeoutMs })
      });
    }
    return projectOps;
  }

  async function workspaceRoot() {
    const paths = api.getCapability("sandbox:paths");
    const configured = typeof paths === "function" ? await paths() : null;
    return String(configured?.workspace || "/workspace").replace(/\/$/, "");
  }

  async function listProjects({ projectsRoot, discover = false, timeoutMs } = {}) {
    if (typeof api.getCapability("sandbox:exec-node") !== "function") {
      return { available: false, projects: [] };
    }
    const root = projectsRoot || `${await workspaceRoot()}/projects`;
    const result = await projects().listProjects({ root, markers: PROJECT_MARKER_FILES, discover, genericNames: GENERIC_PROJECT_NAMES, timeoutMs });
    return { available: true, projects: Array.isArray(result?.projects) ? result.projects : [] };
  }

  async function inspectProject({ projectPath = "" } = {}) {
    const readFile = requireSandboxCapability("sandbox:read-file");
    const listFiles = requireSandboxCapability("sandbox:list-files");
    const files = await listFiles({ rootPath: projectPath, maxDepth: 3 }).then((result) => result?.entries || result || []).catch(() => []);
    // sandbox:read-file returns { content }.
    let meta = null;
    for (const marker of PROJECT_MARKER_FILES) {
      const raw = await readFile({ filePath: `${projectPath}/${marker}` }).then((result) => result?.content ?? null).catch(() => null);
      if (raw == null) continue;
      try { meta = JSON.parse(raw); } catch { meta = null; }
      break;
    }
    return { projectPath, meta, files };
  }

  async function importProject({ projectPath = "", name = "", description = "", sourcePath = "", markerFile = "", meta: extraMeta = {}, timeoutMs } = {}) {
    const marker = String(markerFile || PROJECT_MARKER_FILE).trim();
    if (!PROJECT_MARKER_FILES.includes(marker)) {
      throw new Error(`markerFile must be one of ${PROJECT_MARKER_FILES.join(", ")}`);
    }
    const meta = {
      name: String(name || "").trim(),
      description: String(description || "").trim(),
      importedAt: new Date().toISOString(),
      ...(extraMeta && typeof extraMeta === "object" && !Array.isArray(extraMeta) ? extraMeta : {})
    };
    const result = await projects().importProject({ projectPath, sourcePath, markerFile: marker, meta, timeoutMs });
    return { ok: true, projectPath: result.projectPath, meta: result.meta };
  }

  async function archiveProject({ projectPath = "", archiveRoot = "", name = "", timeoutMs } = {}) {
    const target = String(archiveRoot || "").trim() || `${await workspaceRoot()}/archive/${new Date().toISOString().replace(/[:.]/g, "-")}`;
    const folderName = String(name || "").trim() || String(projectPath || "").split("/").filter(Boolean).pop() || "project";
    const result = await projects().moveProject({ from: projectPath, to: `${target.replace(/\/$/, "")}/${folderName}`, timeoutMs });
    return { ok: true, archivedTo: result.to };
  }

  // --- File-touch tracking: given free text (e.g. a tool transcript), find file path
  // mentions under a configured workspace root. ---

  function trackFiles({ text = "", workspaceRoot = "/workspace" } = {}) {
    const escapedRoot = String(workspaceRoot || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`${escapedRoot}\\/[^\\s"'\`]+`, "g");
    const matches = String(text || "").match(pattern) || [];
    return [...new Set(matches)];
  }

  // --- Transaction engine: propose/approve/apply/rollback, operating on file contents
  // passed in directly by the caller (via sandbox:read-file/write-file when applying) so
  // the risk-classification/diff/hash logic itself needs no sandbox capability and is
  // fully testable in isolation. ---

  async function loadTransactions() {
    return (await api.data.readJson("transactions", { byId: {} })) || { byId: {} };
  }

  async function saveTransactions(state) {
    await api.data.writeJson("transactions", state);
  }

  async function proposeTransaction({ ownerId = "", filePath = "", beforeContent = "", afterContent = "", basisHash = "" } = {}) {
    if (!filePath) throw new Error("filePath is required");
    const currentHash = sha256(beforeContent);
    if (basisHash && basisHash !== currentHash) {
      throw new Error("stale read: the provided basisHash does not match beforeContent — re-read the file before proposing an edit");
    }
    const risk = classifyRisk(filePath);
    const transaction = {
      id: `txn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      ownerId: String(ownerId || "").trim(),
      filePath,
      beforeContent,
      afterContent,
      beforeHash: currentHash,
      diff: unifiedDiffPreview(beforeContent, afterContent),
      risk,
      status: risk === "high" ? "pending_approval" : "approved",
      createdAt: new Date().toISOString(),
      appliedAt: null
    };
    const state = await loadTransactions();
    state.byId[transaction.id] = transaction;
    await saveTransactions(state);
    return transaction;
  }

  async function approveTransaction({ transactionId = "" } = {}) {
    const state = await loadTransactions();
    const transaction = state.byId[transactionId];
    if (!transaction) throw new Error(`transaction ${transactionId} not found`);
    transaction.status = "approved";
    await saveTransactions(state);
    return transaction;
  }

  async function applyTransaction({ transactionId = "" } = {}) {
    const state = await loadTransactions();
    const transaction = state.byId[transactionId];
    if (!transaction) throw new Error(`transaction ${transactionId} not found`);
    if (transaction.status !== "approved") {
      throw new Error(`transaction ${transactionId} is not approved (status: ${transaction.status})`);
    }
    const writeFile = api.getCapability("sandbox:write-file");
    if (typeof writeFile === "function") {
      await writeFile({ filePath: transaction.filePath, content: transaction.afterContent });
    }
    transaction.status = "applied";
    transaction.appliedAt = new Date().toISOString();
    await saveTransactions(state);
    return transaction;
  }

  async function rollbackTransaction({ transactionId = "" } = {}) {
    const state = await loadTransactions();
    const transaction = state.byId[transactionId];
    if (!transaction) throw new Error(`transaction ${transactionId} not found`);
    if (transaction.status !== "applied") {
      throw new Error(`transaction ${transactionId} was never applied (status: ${transaction.status})`);
    }
    const writeFile = api.getCapability("sandbox:write-file");
    if (typeof writeFile === "function") {
      await writeFile({ filePath: transaction.filePath, content: transaction.beforeContent });
    }
    transaction.status = "rolled_back";
    await saveTransactions(state);
    return transaction;
  }

  return {
    id: "workspace",
    name: "Workspace",
    version: "0.3.0",
    description: "Project discovery/import/archive and a safe file-edit transaction engine (propose/approve/apply/rollback with risk classification), built on top of the sandbox plugin's file primitives.",
    manifest: MANIFEST,

    async init(pluginApi) {
      api = pluginApi;

      const files = createContainerFileOps({
        execNode: (script, payload, timeoutMs) => requireSandboxCapability("sandbox:exec-node")({ script, payload, timeoutMs })
      });
      const transactionRoot = path.dirname(api.data.path("transactions"));
      const transactions = createWorkspaceTransactionService({
        compactTaskText: (value = "", max = 220) => {
          const text = String(value || "").replace(/\s+/g, " ").trim();
          return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 3)).trimEnd()}...`;
        },
        editContainerTextFile: (target, args) => files.editTextFile(target, args),
        emitCoreEvent: async (event) => api.runHook?.("workspace:transaction-event", event),
        fs,
        moveContainerPath: (from, to, options) => files.movePath(from, to, options),
        pathModule: path,
        // { path, size, contentBase64 }; a missing file fails with code ENOENT.
        readContainerFileBuffer: (target) => requireSandboxCapability("sandbox:read-file-buffer")({ filePath: target }),
        // Callers pass container paths (the host resolves its own relative tool paths first).
        resolveToolPath: (value = "") => String(value || "").trim(),
        transactionRoot,
        writeContainerTextFile: (target, content, options) => files.writeTextFile(target, content, options)
      });

      api.provideCapability("workspace:txn:write-file", async ({ args = {}, context = {} } = {}) => transactions.transactWriteFile(args, context));
      api.provideCapability("workspace:txn:edit-file", async ({ args = {}, context = {} } = {}) => transactions.transactEditFile(args, context));
      api.provideCapability("workspace:txn:move-path", async ({ args = {}, context = {} } = {}) => transactions.transactMovePath(args, context));
      api.provideCapability("workspace:txn:propose-external-edit", async ({ input = {}, context = {} } = {}) => transactions.proposeExternalEditTransaction(input, context));
      api.provideCapability("workspace:txn:propose-side-effect", async ({ input = {}, context = {} } = {}) => transactions.proposeExternalSideEffectTransaction(input, context));
      api.provideCapability("workspace:txn:complete-external", async ({ transactionId = "", result = {} } = {}) => transactions.completeExternalTransaction(transactionId, result));
      api.provideCapability("workspace:txn:approve", async ({ transactionId = "", decision = {} } = {}) => transactions.approveTransaction(transactionId, decision));
      api.provideCapability("workspace:txn:reject", async ({ transactionId = "", decision = {} } = {}) => transactions.rejectTransaction(transactionId, decision));
      api.provideCapability("workspace:txn:apply-approved", async ({ transactionId = "" } = {}) => transactions.applyApprovedTransaction(transactionId));
      api.provideCapability("workspace:txn:rollback", async ({ transactionId = "", options = {} } = {}) => transactions.rollbackTransaction(transactionId, options));
      api.provideCapability("workspace:txn:get", async ({ transactionId = "" } = {}) => transactions.readTransaction(transactionId));
      api.provideCapability("workspace:txn:list", async ({ taskId = "" } = {}) => transactions.listTransactionsForTask(taskId));
      api.provideCapability("workspace:txn:validate-read-basis", async ({ path: target = "", expectedHash = "" } = {}) => transactions.validateReadBasis(target, expectedHash));
      api.provideCapability("workspace:write-text-file", async ({ filePath = "", content = "", append = false, timeoutMs } = {}) => files.writeTextFile(filePath, content, { append, timeoutMs }));
      api.provideCapability("workspace:edit-text-file", async ({ filePath = "", ...edit } = {}) => files.editTextFile(filePath, edit));
      api.provideCapability("workspace:move-path", async ({ from = "", to = "", overwrite = false, timeoutMs } = {}) => files.movePath(from, to, { overwrite, timeoutMs }));

      api.provideCapability("workspace:list-projects", async (args = {}) => listProjects(args));
      api.provideCapability("workspace:inspect-project", async (args = {}) => inspectProject(args));
      api.provideCapability("workspace:import-project", async (args = {}) => importProject(args));
      api.provideCapability("workspace:archive-project", async (args = {}) => archiveProject(args));
      api.provideCapability("workspace:summarize-project", async (args = {}) => projects().summarizeProject(args));
      api.provideCapability("workspace:move-project", async (args = {}) => projects().moveProject(args));
      api.provideCapability("workspace:copy-project", async (args = {}) => projects().copyProject(args));
      api.provideCapability("workspace:track-files", (args = {}) => trackFiles(args));
      api.provideCapability("workspace:propose-transaction", async (args = {}) => proposeTransaction(args));
      api.provideCapability("workspace:approve-transaction", async (args = {}) => approveTransaction(args));
      api.provideCapability("workspace:apply-transaction", async (args = {}) => applyTransaction(args));
      api.provideCapability("workspace:rollback-transaction", async (args = {}) => rollbackTransaction(args));
    },

    async registerRoutes({ app }) {
      app.get("/api/workspace/projects", async (req, res) => {
        try {
          res.json({ ok: true, ...(await listProjects({ projectsRoot: req.query?.projectsRoot })) });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to list projects") });
        }
      });

      app.get("/api/workspace/projects/inspect", async (req, res) => {
        try {
          res.json({ ok: true, ...(await inspectProject({ projectPath: req.query?.projectPath })) });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to inspect project") });
        }
      });

      app.post("/api/workspace/projects/import", async (req, res) => {
        try {
          res.json(await importProject(req.body || {}));
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to import project") });
        }
      });

      app.post("/api/workspace/projects/archive", async (req, res) => {
        try {
          res.json(await archiveProject(req.body || {}));
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to archive project") });
        }
      });

      app.post("/api/workspace/transactions", async (req, res) => {
        try {
          res.json({ ok: true, transaction: await proposeTransaction(req.body || {}) });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to propose transaction") });
        }
      });

      app.get("/api/workspace/transactions", async (_req, res) => {
        const state = await loadTransactions();
        res.json({ ok: true, transactions: Object.values(state.byId) });
      });

      app.post("/api/workspace/transactions/:transactionId/approve", async (req, res) => {
        try {
          res.json({ ok: true, transaction: await approveTransaction({ transactionId: req.params?.transactionId }) });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to approve transaction") });
        }
      });

      app.post("/api/workspace/transactions/:transactionId/apply", async (req, res) => {
        try {
          res.json({ ok: true, transaction: await applyTransaction({ transactionId: req.params?.transactionId }) });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to apply transaction") });
        }
      });

      app.post("/api/workspace/transactions/:transactionId/rollback", async (req, res) => {
        try {
          res.json({ ok: true, transaction: await rollbackTransaction({ transactionId: req.params?.transactionId }) });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to rollback transaction") });
        }
      });
    }
  };
}
