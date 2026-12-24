// Nova Runtime: Nova's engine (queue-first task execution, intake/triage, native replies,
// worker prompting and tools, escalation, reshape, flight recorder, regressions)
// as a Genesis plugin.
//
// It replaces the catalog's agent-runtime and keeps its contract: the tasks:* / agent:run
// and cron:* capabilities and the standard task hooks (docs/hooks.md in genesis-runtime), so catalog
// plugins that follow agent tasks work with Nova. It also publishes the runtime context
// Nova-era plugins read (createQueuedTask, mailDomainContext, getObserverConfig, ...).
//
// Load order matters: catalog plugins such as mail read that runtime context during their own
// init, so this plugin initialises first (startupPriority 5) and builds Nova's core there.
// Its routes are registered in registerRoutes({ app }); its timers start on runtime:startup.
//
// Host services come from the Nova host (server.js) as host capabilities:
//   nova-host:context   paths, port, admin security, regression access
//   nova-host:attach    lets the host ask Nova for voice-lock state

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createNovaCore } from "./lib/nova-core.js";
import { createNovaCron } from "./lib/nova-cron.js";
import { NOVA_WORKER_TOOL_NAMES } from "./lib/server/genesis-worker-tools.js";

const pluginDir = path.dirname(fileURLToPath(import.meta.url));

const MANIFEST = {
  schemaVersion: 1,
  startupPriority: 5,
  permissions: {
    routes: true,
    uiPanels: true,
    data: true,
    capabilities: [
      "tasks:create", "tasks:get", "tasks:list", "tasks:update", "tasks:abort", "tasks:dispatch", "tasks:status",
      "agent:run", "cron:upsert", "cron:remove", "cron:list", "cron:tick",
      "nova:autonomy:host", "nova:autonomy:attach", "nova:identity:host", "nova:identity:attach"
    ],
    hooks: ["runtime:startup", "runtime:shutdown", "runtime:tick:1m", "cron:definitions:list", "brain:registry:changed", "workspace:transaction-event"],
    runtimeContext: ["*"],
    tools: [...NOVA_WORKER_TOOL_NAMES],
    toolUse: true,
    introspection: true,
    contextCollect: true
  },
  compatibility: { coreApiMin: "1.10.0", coreApiMax: "" },
  dependencies: {
    requiredCapabilities: ["nova-host:context"],
    optionalCapabilities: ["nova-host:attach", "secrets:get", "secrets:set", "secrets:delete", "brain:chat", "brain:registry", "brain:registry:save",
      "document:index", "document:overview", "document:normalize", "document:search-summary",
      "retrieval:search", "retrieval:ingest", "retrieval:status", "retrieval:clear", "retrieval:config", "retrieval:config:save",
      "sandbox:ensure-container", "sandbox:exec-node", "sandbox:run-shell", "sandbox:read-file", "sandbox:write-file", "sandbox:list-files",
      "sandbox:read-file-buffer", "sandbox:append-file", "sandbox:mkdir", "sandbox:stat", "sandbox:readdir", "sandbox:rm", "sandbox:rename",
      "sandbox:exists", "sandbox:status", "sandbox:config", "sandbox:config:save",
      "memory:ensure-scaffolding", "memory:append-daily-note", "memory:append-question-log", "memory:append-lesson", "memory:query-lessons",
      "memory:choose-question", "memory:apply-answer", "memory:config", "memory:config:save",
      "workspace:txn:write-file", "workspace:txn:edit-file", "workspace:txn:move-path", "workspace:txn:propose-external-edit",
      "workspace:txn:propose-side-effect", "workspace:txn:complete-external", "workspace:txn:approve", "workspace:txn:reject",
      "workspace:txn:apply-approved", "workspace:txn:rollback", "workspace:txn:get", "workspace:txn:list", "workspace:txn:validate-read-basis",
      "workspace:write-text-file", "workspace:list-projects", "workspace:summarize-project", "workspace:import-project", "workspace:archive-project", "workspace:move-project", "workspace:copy-project", "workspace:edit-text-file", "workspace:move-path"]
  },
  security: { isolation: "inprocess" }
};

async function copyIfMissing(from, to) {
  try {
    await fs.access(to);
  } catch {
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.copyFile(from, to);
  }
}

function flattenTasks(all = {}) {
  return Object.entries(all || {}).flatMap(([folder, tasks]) =>
    Array.isArray(tasks) ? tasks.map((task) => ({ folder, ...task })) : []);
}

export default function createNovaRuntimePlugin() {
  let core = null;

  return {
    id: "nova-runtime",
    name: "Nova Runtime",
    version: "2.0.0-alpha.0",
    description: "Nova's engine: queue-first task execution, multi-brain routing, intake and native replies, sandboxed worker tools, escalation and reshape, flight recorder, periodic jobs. Replaces agent-runtime and keeps its contract.",
    manifest: MANIFEST,

    async init(api) {
      const hostContext = api.getCapability("nova-host:context");
      if (typeof hostContext !== "function") {
        throw new Error("nova-runtime needs the Nova host (nova-host:context); it cannot run on a plain Genesis server");
      }
      const host = await hostContext();
      const dataRoot = path.join(host.dataRoot, "nova");
      await fs.mkdir(dataRoot, { recursive: true });
      for (const name of ["observer.language.json", "observer.lexicon.json"]) {
        await copyIfMissing(path.join(pluginDir, "defaults", name), path.join(dataRoot, name));
      }

      core = await createNovaCore({
        ...host,
        api,
        dataRoot,
        defaultsRoot: path.join(pluginDir, "defaults")
      });
      await core.initialize();
      // Nova's built-in worker tools, as Genesis tools (lib/server/genesis-worker-tools.js).
      core.registerWorkerTools();

      const attach = api.getCapability("nova-host:attach");
      if (typeof attach === "function") {
        attach({
          getVoiceProfileCount: () => core.getVoiceProfileCount(),
          isVoiceLockDisabled: () => core.isVoiceLockDisabled()
        });
      }

      // The agent-runtime contract, on Nova's queue.
      api.provideCapability("tasks:create", async ({ request = "", message = "", brainId = "", sessionId = "Main", metadata = {}, source = "", ...rest } = {}) =>
        core.createQueuedTask({
          message: String(message || request || "").trim(),
          sessionId,
          ...(brainId ? { requestedBrainId: brainId } : {}),
          notes: String(rest.notes || "Queued through tasks:create.").trim(),
          taskMeta: { ...(metadata && typeof metadata === "object" ? metadata : {}), ...(source ? { source } : {}) }
        }));
      api.provideCapability("tasks:get", async ({ taskId } = {}) => core.findTaskById(String(taskId || "")));
      api.provideCapability("tasks:list", async ({ status = "" } = {}) => {
        const tasks = flattenTasks(await core.listAllTasks());
        return status ? tasks.filter((task) => task.status === status) : tasks;
      });
      api.provideCapability("tasks:abort", async ({ taskId, reason } = {}) => core.abortActiveTask(String(taskId || ""), reason));
      api.provideCapability("tasks:update", async ({ taskId, patch = {} } = {}) => {
        if (typeof patch?.answer === "string") {
          return core.answerWaitingTask(String(taskId || ""), patch.answer, patch.sessionId || "Main");
        }
        if (["aborted", "cancelled", "failed"].includes(String(patch?.status || ""))) {
          return core.abortActiveTask(String(taskId || ""), patch.reason);
        }
        throw new TypeError("nova-runtime tasks:update supports { answer } and { status: \"aborted\" } only");
      });
      api.provideCapability("tasks:dispatch", async () => {
        core.scheduleTaskDispatch(0);
        return { ok: true };
      });
      api.provideCapability("tasks:status", async () => {
        const all = await core.listAllTasks();
        return Object.fromEntries(Object.entries(all || {}).map(([folder, tasks]) => [folder, Array.isArray(tasks) ? tasks.length : 0]));
      });
      api.provideCapability("agent:run", async ({ request = "", message = "", sessionId = "Main", brainId = "" } = {}) =>
        core.createQueuedTask({
          message: String(message || request || "").trim(),
          sessionId,
          ...(brainId ? { requestedBrainId: brainId } : {}),
          notes: "Queued through agent:run."
        }));

      // Nova's periodic jobs are the nova-autonomy plugin's: it takes the services it needs and
      // attaches its jobs (opportunity scan, helper scouts, question maintenance, recreation,
      // mail watch), which the queue and the timers then run.
      api.provideCapability("nova:autonomy:host", () => core.buildAutonomyHost());
      api.provideCapability("nova:autonomy:attach", (jobs = null) => {
        core.attachAutonomy(jobs);
        return true;
      });
      // Persona and trust policy are the nova-identity plugin's.
      api.provideCapability("nova:identity:host", () => core.buildIdentityHost());
      api.provideCapability("nova:identity:attach", (identity = null) => {
        core.attachIdentity(identity);
        return true;
      });

      // The agent-runtime cron contract, for plugins that schedule work with cron:upsert.
      const cron = createNovaCron({
        api,
        createTask: (input) => core.createQueuedTask({ sessionId: "scheduler", ...input }),
        getTask: (taskId) => core.findTaskById(taskId)
      });
      api.provideCapability("cron:upsert", (job = {}) => cron.upsert(job));
      api.provideCapability("cron:remove", (args = {}) => cron.remove(args));
      api.provideCapability("cron:list", () => cron.list());
      api.provideCapability("cron:tick", () => cron.tick());
      api.addHook("runtime:tick:1m", async (payload) => {
        await cron.tick().catch(() => {});
        return payload;
      });
      api.addHook("cron:definitions:list", async (payload = {}) => {
        const definitions = Array.isArray(payload?.definitions) ? payload.definitions : [];
        return { ...payload, definitions: [...definitions, ...(await cron.definitions().catch(() => []))] };
      });

      // Brain edits made through model-provider's own routes reach Nova's view of the brains.
      api.addHook("brain:registry:changed", async (payload) => {
        core.onBrainRegistryChanged(payload);
        return payload;
      });

      // Transactions run in the catalog workspace plugin; their events feed Nova's event stream.
      api.addHook("workspace:transaction-event", async (event) => {
        await Promise.resolve(core.onWorkspaceTransactionEvent(event)).catch(() => {});
        return event;
      });

      api.addHook("runtime:startup", async (payload) => {
        await core.start();
        return payload;
      });
      api.addHook("runtime:shutdown", async (payload) => {
        await core.stop(payload?.reason || "shutdown");
        return payload;
      });
    },

    async registerRoutes({ app }) {
      await core.registerRoutes(app);
    },

    async onDisable() {
      await core?.stop("plugin-disabled");
    }
  };
}
