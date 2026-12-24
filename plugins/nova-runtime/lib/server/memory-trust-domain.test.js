import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createGenesisPluginManager } from "genesis-runtime/plugin-system";
import createMemoryPlugin from "../../../_catalog/genesis-plugins/core/memory/memory-plugin.js";
import { createSandboxStateStore } from "./sandbox-state-store.js";
import { createMemoryTrustDomain } from "./memory-trust-domain.js";
import { createNovaTrust } from "../../../nova-identity/lib/trust.js";

// Day keys in Sydney time, as Nova and the memory plugin file their day logs.
const sydneyDay = (value = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
const CONTAINER_ROOT = "/home/nova/.observer-sandbox/workspace";

// The catalog sandbox plugin's file capabilities over an in-memory container.
function sandboxStandIn(files) {
  const dirs = new Set();
  const handlers = {
    "sandbox:read-file": async ({ filePath }) => {
      if (!files.has(filePath)) throw Object.assign(new Error(`ENOENT ${filePath}`), { code: "ENOENT" });
      return { content: files.get(filePath) };
    },
    "sandbox:write-file": async ({ filePath, content }) => { files.set(filePath, content); return { ok: true }; },
    "sandbox:append-file": async ({ filePath, content }) => { files.set(filePath, (files.get(filePath) || "") + content); return { ok: true }; },
    "sandbox:exists": async ({ filePath }) => ({ exists: files.has(filePath) || dirs.has(filePath) }),
    "sandbox:mkdir": async ({ filePath }) => { dirs.add(filePath); return { ok: true }; },
    "sandbox:readdir": async () => ({ entries: [] }),
    "sandbox:rm": async ({ filePath }) => { files.delete(filePath); return { ok: true }; },
    "sandbox:rename": async ({ filePath, newPath }) => { files.set(newPath, files.get(filePath)); files.delete(filePath); return { ok: true }; },
    "sandbox:stat": async ({ filePath }) => ({ isFile: files.has(filePath), isDirectory: dirs.has(filePath), size: 0, mtimeMs: 0 })
  };
  return () => ({
    id: "sandbox", name: "Sandbox stand-in", version: "0.0.0",
    manifest: {
      schemaVersion: 1,
      permissions: { routes: false, uiPanels: false, data: false, capabilities: Object.keys(handlers), hooks: [], runtimeContext: [], tools: [] },
      compatibility: { coreApiMin: "1.0.0", coreApiMax: "" },
      dependencies: { requiredCapabilities: [], optionalCapabilities: [] },
      security: { isolation: "inprocess" }
    },
    init(api) {
      for (const [name, handler] of Object.entries(handlers)) api.provideCapability(name, handler);
    }
  });
}

async function withNovaMemory(run, { memory = true, identity: withIdentity = false } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nova-memory-"));
  const files = new Map();
  const manager = createGenesisPluginManager({ fs, path, runtimeRoot: path.join(root, "runtime"), profile: {}, getAppConfig: () => ({}) });
  manager.use(sandboxStandIn(files));
  if (memory) manager.use(createMemoryPlugin);
  // Nova names its prompt workspace by host path; the state store maps it into the container.
  const promptWorkspaceRoot = path.join(root, "agent-workspaces", "nova");
  const promptFilesRoot = path.join(promptWorkspaceRoot, "prompt-files");
  const memoryRoot = path.join(promptWorkspaceRoot, "memory");
  const call = (name, args) => manager.getCapability(name)(args);
  const store = createSandboxStateStore({ call, fs, path, promptWorkspaceRoot, observerContainerWorkspaceRoot: CONTAINER_ROOT });
  let observerConfig = { app: { trust: { records: [{ label: "Sam", email: "Sam@Example.com", trustLevel: "trusted", phoneNumbers: ["+61 400 000 000"] }] } } };
  // nova-identity's trust policy, as the plugin attaches it.
  const identity = withIdentity
    ? {
        trust: createNovaTrust({
          getObserverConfig: () => observerConfig,
          getVoicePatternStore: () => ({ profiles: [] }),
          getPersonaName: () => "Nova",
          hashRef: (value = "") => `h${String(value).length}`
        })
      }
    : null;
  const domain = createMemoryTrustDomain({
    compactTaskText: (value = "", max = 120) => String(value).slice(0, max),
    ensureVolumeFile: (filePath, content) => store.ensureFile(filePath, content),
    formatDayKey: (value = Date.now()) => sydneyDay(value),
    fs: store.fs,
    getCapability: (name) => manager.getCapability(name),
    getIdentity: () => identity,
    getObserverConfig: () => observerConfig,
    getVoicePatternStore: () => ({ profiles: [] }),
    hashRef: (value = "") => `h${String(value).length}`,
    observerContainerWorkspaceRoot: CONTAINER_ROOT,
    path,
    promptFilesRoot,
    promptMailRulesPath: path.join(promptFilesRoot, "MAIL-RULES.md"),
    promptMemoryBriefingsRoot: path.join(memoryRoot, "briefings"),
    promptMemoryCuratedPath: path.join(promptFilesRoot, "MEMORY.md"),
    promptMemoryDailyRoot: memoryRoot,
    promptMemoryPersonalDailyRoot: path.join(memoryRoot, "personal"),
    promptMemoryQuestionsRoot: path.join(memoryRoot, "questions"),
    promptMemoryReadmePath: path.join(memoryRoot, "README.md"),
    promptPersonalPath: path.join(promptFilesRoot, "PERSONAL.md"),
    promptProjectsRoot: path.join(promptWorkspaceRoot, "projects"),
    promptTodayBriefingPath: path.join(promptFilesRoot, "TODAY.md"),
    promptUserPath: path.join(promptFilesRoot, "USER.md"),
    queueMaintenanceLogPath: path.join(root, "queue-maintenance.md"),
    saveDocumentRulesState: async () => {}
  });
  try {
    await manager.initialize();
    await run({ domain, files, manager, root });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

const day = () => sydneyDay();

test("Nova's memory files live in the container, written by the catalog memory plugin", async () => {
  await withNovaMemory(async ({ domain, files, manager }) => {
    assert.equal(await domain.syncMemoryConfig(), true);
    assert.deepEqual(await manager.getCapability("memory:config")(), { storage: "sandbox", sandboxRoot: CONTAINER_ROOT, assistantName: "Nova" });

    await domain.ensurePromptWorkspaceScaffolding();
    for (const name of ["USER.md", "MEMORY.md", "PERSONAL.md", "MAIL-RULES.md", "TODAY.md"]) {
      assert.ok(files.has(`${CONTAINER_ROOT}/prompt-files/${name}`), `${name} scaffolded`);
    }
    assert.match(files.get(`${CONTAINER_ROOT}/prompt-files/USER.md`), /the human Nova is helping/);
    assert.ok(files.has(`${CONTAINER_ROOT}/memory/personal/${day()}.md`));
    assert.ok(files.has(`${CONTAINER_ROOT}/memory/briefings/${day()}.md`));

    await domain.appendDailyAssistantMemory("Document Briefing", "Native document sweep updated", ["Tracked 3 documents."]);
    await domain.appendDailyOperationalMemory("Queue tidy", ["Closed 2 stale tasks"]);
    const daily = files.get(`${CONTAINER_ROOT}/memory/${day()}.md`);
    assert.match(daily, /## Document Briefing .*\n- Summary: Native document sweep updated\n- Tracked 3 documents\./);
    assert.match(daily, /## Queue Maintenance .*\n- Summary: Queue tidy\n- Closed 2 stale tasks/);

    await domain.appendDailyQuestionLog({ message: "find documents about invoices", route: "native", taskRefs: [{ id: "task-1", codename: "violet-lantern" }] });
    assert.match(files.get(`${CONTAINER_ROOT}/memory/questions/${day()}.md`), /- Process codes: violet-lantern/);

    await domain.appendRepairLesson({ taskMessage: "Rebuild the index", repeatedCalls: "shell_command ls", repairNote: "list once, then read" });
    await domain.appendSuccessLesson({ taskMessage: "Write the summary", toolsUsed: ["write_file"], changedFiles: 1 });
    const lessons = await domain.queryRepairLessons(["rebuild", "index"]);
    assert.equal(lessons.length, 1);
    assert.match(lessons[0], /Stuck on: shell_command ls/);
    assert.match(files.get(`${CONTAINER_ROOT}/prompt-files/SUCCESS-LESSONS.md`), /Tools: write_file/);
  });
});

test("question maintenance: Nova keeps the rotation, the catalog applies answers", async () => {
  await withNovaMemory(async ({ domain, files }) => {
    await domain.ensurePromptWorkspaceScaffolding();
    const first = await domain.chooseQuestionMaintenanceTarget({ recentQuestionTargetKeys: [], questionCycleIndex: 1 });
    assert.equal(first.key, "user_name");
    const applied = await domain.applyQuestionMaintenanceAnswer({ targetKey: "user_name", answer: "Sam Taylor" });
    assert.equal(applied.updated, true);
    assert.match(files.get(`${CONTAINER_ROOT}/prompt-files/USER.md`), /- Name: Sam Taylor\n- Preferred short name:\n/);
    const next = await domain.chooseQuestionMaintenanceTarget({ recentQuestionTargetKeys: ["user_name"], questionCycleIndex: 2 });
    assert.equal(next.key, "user_short_name");
  });
});

test("trust decisions come from the attached nova-identity policy", async () => {
  await withNovaMemory(async ({ domain }) => {
    const config = domain.getAppTrustConfig();
    assert.equal(config.records[0].email, "sam@example.com");
    assert.deepEqual(config.phoneSources[0].phoneNumbers, ["+61400000000"]);
    const sender = domain.assessEmailSourceIdentity({ fromName: "Sam", fromAddress: "SAM@example.com" });
    assert.equal(sender.trustLevel, "trusted");
    assert.equal(sender.matchedBy, "email");
    assert.equal(domain.getSourceTrustPolicy(sender.trustLevel).canExecuteCommands, true);
    assert.equal(domain.assessEmailSourceIdentity({ fromAddress: "x@y.z" }).trustLevel, "unknown");
    assert.deepEqual(domain.inspectMailCommand({ subject: "[nova]: book the dentist" }), { detected: true, text: "book the dentist" });
    assert.equal(domain.sanitizeTrustRecordForConfig({ label: "V", signature: [0.1, 0.2] }).signature.length, 0);
  }, { identity: true });
});

test("without nova-identity every sender is unknown and no mail command is recognised", async () => {
  await withNovaMemory(async ({ domain }) => {
    // Records still normalize (they are the user's data), but no policy trusts them.
    assert.equal(domain.getAppTrustConfig().records[0].email, "sam@example.com");
    assert.equal(domain.assessEmailSourceIdentity({ fromAddress: "sam@example.com" }).trustLevel, "unknown");
    assert.equal(domain.getSourceTrustPolicy("trusted").canExecuteCommands, false);
    assert.equal(domain.getSourceTrustPolicy("trusted").requiresUserDecision, true);
    assert.equal(domain.inspectMailCommand({ subject: "[nova]: book the dentist" }).detected, false);
  });
});

test("without the memory plugin, memory calls do nothing instead of failing", async () => {
  await withNovaMemory(async ({ domain }) => {
    assert.equal(await domain.syncMemoryConfig(), false);
    await domain.appendDailyOperationalMemory("x", ["y"]);
    assert.deepEqual(await domain.queryRepairLessons(["anything"]), []);
    assert.equal(await domain.chooseQuestionMaintenanceTarget({}), null);
  }, { memory: false });
});
