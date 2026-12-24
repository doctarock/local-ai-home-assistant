// Ported from genesis-core's server/memory-trust-domain.js. That module mixed two concerns:
// (1) trust-record normalization, which now lives entirely in observer-compat/server/trust.js
// and is NOT re-ported here (see plugins that need trust concepts import it directly), and
// (2) a "prompt memory" system — markdown scaffolding, daily logs, a repair/success lesson
// journal, and a "question maintenance" mechanic for periodically asking the human to fill in
// gaps in USER.md/MEMORY.md/PERSONAL.md. This plugin ports (2) only.
//
// The original hardcoded a Docker sandbox path (/home/nova/.observer-sandbox/...) reachable
// only via container exec. That was already plain host filesystem I/O under the hood (fs.mkdir,
// fs.readFile, fs.writeFile, fs.appendFile) — no docker exec involved — so it ports directly to
// local disk here. The workspace root is resolved from this plugin's own scoped data directory
// via api.data.path(), not a fixed container path.
//
// Simplifications vs. the original:
// - Legacy-file migration/renaming logic in ensurePromptWorkspaceScaffolding (moving old
//   AGENTS.md/SOUL.md/TOOLS.md/MAIL-RULES.md root files into prompt-files/, migrating ad-hoc
//   project directories into projects/) was dropped — that existed to migrate real Nova
//   deployments off an older on-disk layout. A fresh Genesis plugin has no legacy layout to
//   migrate, so scaffolding here just creates the current directory/file layout directly.
// - backfillRecentMaintenanceMemory (which mined Nova's task-queue maintenance log for
//   "Closed/Advanced/Archived" lines and replayed them into the daily memory log) was dropped
//   entirely: it depends on a Nova task-queue subsystem (queueMaintenanceLogPath) that has no
//   Genesis equivalent and is out of scope for this extraction.
// - queryRepairLessons dropped the optional Qdrant vector-search augmentation
//   (context.searchChunks) since Genesis has no retrieval/indexing plugin yet. The keyword
//   scoring over LOOP-LESSONS.md blocks (the primary path) is preserved as-is.
// - The "question maintenance" rotation state (which targets were asked recently, the
//   round-robin cycle index) used to live on an external Nova task object
//   (task.recentQuestionTargetKeys / task.questionCycleIndex). Here it is persisted by this
//   plugin itself via api.data as small JSON state, since Genesis has no task-queue plugin to
//   own that state.
// - TODAY.md / briefings / AGENTS.md / SOUL.md / TOOLS.md / MAIL-RULES.md scaffolding was
//   dropped — those are other Nova subsystems' files (daily briefings, mail rules), not part of
//   the memory domain this extraction covers.
//
// 0.3.0:
// - storage "sandbox" (memory:config:save { storage, sandboxRoot }) keeps every file inside the
//   sandbox container through the sandbox plugin's file capabilities, so an agent working in the
//   sandbox sees and edits the same files. "local" (the default) is unchanged.
// - assistantName personalises the scaffolded headers; scaffolding is checked once per day.
// - capabilities for a host that keeps its own question rotation: memory:choose-question,
//   memory:apply-answer, memory:question-targets, memory:profile-files; plus
//   memory:append-question-log, memory:ensure-scaffolding, memory:paths, memory:config(:save);
//   memory:query-lessons takes kind "repair" (default) or "success".
// (The 0.2.0 header line about Genesis having no retrieval plugin is out of date: hosts can
// combine memory:query-lessons with retrieval:search.)
import fs from "node:fs/promises";
import path from "node:path";

function escapeRegex(value = "") {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compactTaskText(value, maxLength = 120) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

function formatDayKey(value = Date.now()) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Australia/Sydney",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date(value));
    const year = parts.find((part) => part.type === "year")?.value || "0000";
    const month = parts.find((part) => part.type === "month")?.value || "00";
    const day = parts.find((part) => part.type === "day")?.value || "00";
    return `${year}-${month}-${day}`;
  } catch {
    return new Date(value).toISOString().slice(0, 10);
  }
}

function formatTimeForUser(value = Date.now()) {
  try {
    return new Date(value).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  } catch {
    return new Date(value).toString();
  }
}

function isValidDayKey(value = "") {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "").trim());
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readTextOrEmpty(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return "";
  }
}

async function appendVolumeText(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.appendFile(filePath, content, "utf8");
}

async function ensureVolumeFile(filePath, content) {
  if (await fileExists(filePath)) return;
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, "utf8");
}

// ---------------------------------------------------------------------------
// Pure markdown parsing/section-editing helpers. Ported verbatim (logic-wise)
// from memory-trust-domain.js — these are string-in/string-out and fully testable.
// ---------------------------------------------------------------------------

function normalizeMemoryBulletValue(value = "") {
  return compactTaskText(String(value || "").replace(/\s+/g, " ").trim(), 240);
}

// The field's value is the rest of its own line. (Up to 0.2.0 the patterns used \s, which crosses
// newlines: an empty "- Name:" read the next line as its value, and setting it replaced that line.)
function parseMarkdownFieldValue(content = "", label = "") {
  const pattern = new RegExp(`^[ \\t]*-[ \\t]*${escapeRegex(label)}:[ \\t]*(.*?)[ \\t]*$`, "im");
  const match = String(content || "").match(pattern);
  return match ? String(match[1] || "").trim() : "";
}

function updateMarkdownFieldValue(content = "", label = "", value = "") {
  const normalizedValue = String(value || "").trim();
  const pattern = new RegExp(`^([ \\t]*-[ \\t]*${escapeRegex(label)}:[ \\t]*)(.*)$`, "im");
  if (pattern.test(String(content || ""))) {
    return String(content || "").replace(pattern, (_line, prefix) => `${prefix.replace(/[ \t]*$/, "")} ${normalizedValue}`);
  }
  return String(content || "");
}

function getMarkdownSectionInfo(content = "", sectionTitle = "") {
  const lines = String(content || "").split(/\r?\n/);
  const heading = `## ${String(sectionTitle || "").trim()}`;
  const startIndex = lines.findIndex((line) => line.trim() === heading);
  if (startIndex === -1) {
    return { lines, startIndex: -1, endIndex: lines.length, bullets: [] };
  }
  let endIndex = lines.length;
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    if (/^##\s+/.test(lines[index].trim())) {
      endIndex = index;
      break;
    }
  }
  const bullets = lines
    .slice(startIndex + 1, endIndex)
    .map((line) => line.match(/^\s*-\s*(.*)\s*$/))
    .filter(Boolean)
    .map((match) => String(match[1] || "").trim())
    .filter((value) => value && value !== "-");
  return { lines, startIndex, endIndex, bullets };
}

function upsertMarkdownSectionBullet(content = "", sectionTitle = "", bulletValue = "", { replacePlaceholder = true } = {}) {
  const normalizedBullet = normalizeMemoryBulletValue(bulletValue);
  if (!normalizedBullet) return String(content || "");
  const { lines, startIndex, endIndex, bullets } = getMarkdownSectionInfo(content, sectionTitle);
  if (startIndex === -1) return String(content || "");
  if (bullets.some((entry) => entry.toLowerCase() === normalizedBullet.toLowerCase())) {
    return String(content || "");
  }
  if (replacePlaceholder) {
    for (let index = startIndex + 1; index < endIndex; index += 1) {
      if (/^\s*-\s*$/.test(lines[index])) {
        lines[index] = `- ${normalizedBullet}`;
        return `${lines.join("\n").replace(/\s+$/, "")}\n`;
      }
    }
  }
  lines.splice(endIndex, 0, `- ${normalizedBullet}`);
  return `${lines.join("\n").replace(/\s+$/, "")}\n`;
}

// ---------------------------------------------------------------------------
// Question-maintenance targets/expansions. Ported verbatim; branding genericized.
// ---------------------------------------------------------------------------

const QUESTION_MAINTENANCE_TARGETS = [
  { key: "user_name", fileName: "USER.md", mode: "field", label: "Name", question: "What name should I record for you in USER.md?" },
  { key: "user_short_name", fileName: "USER.md", mode: "field", label: "Preferred short name", question: "What short name should I use for you by default?" },
  { key: "user_priorities", fileName: "USER.md", mode: "section", section: "Ongoing Priorities", question: "What is one current ongoing priority I should record for you?" },
  { key: "user_communication", fileName: "USER.md", mode: "section", section: "Communication Preferences", question: "How would you like me to present updates and results by default?" },
  { key: "memory_stable_facts", fileName: "MEMORY.md", mode: "section", section: "Stable Facts", question: "What is one stable fact about you or your situation that I should remember long-term?" },
  { key: "memory_preferences", fileName: "MEMORY.md", mode: "section", section: "Preferences", question: "What is one preference or workflow habit I should keep in MEMORY.md?" },
  { key: "memory_projects", fileName: "MEMORY.md", mode: "section", section: "Ongoing Projects", question: "Which ongoing project should I record as important right now?" },
  { key: "personal_preferences", fileName: "PERSONAL.md", mode: "section", section: "Personal Preferences", question: "What is one personal preference or taste I should remember?" },
  { key: "personal_standing_instructions", fileName: "PERSONAL.md", mode: "section", section: "Standing Instructions", question: "What is one standing instruction you want me to keep following automatically?" }
];

const QUESTION_MAINTENANCE_EXPANSIONS = [
  { key: "expand_priorities", fileName: "USER.md", mode: "section", section: "Ongoing Priorities", question: "What is another current priority I should keep in mind for you?" },
  { key: "expand_communication", fileName: "USER.md", mode: "section", section: "Communication Preferences", question: "What is another communication preference I should follow by default?" },
  { key: "expand_memory_projects", fileName: "MEMORY.md", mode: "section", section: "Ongoing Projects", question: "What is another ongoing project or area I should track in memory?" },
  { key: "expand_standing_instructions", fileName: "PERSONAL.md", mode: "section", section: "Standing Instructions", question: "What is another standing instruction or habit you want me to follow?" }
];

const ALL_QUESTION_MAINTENANCE_TARGETS = [...QUESTION_MAINTENANCE_TARGETS, ...QUESTION_MAINTENANCE_EXPANSIONS];

function getQuestionMaintenanceTargetState(target, fileContents) {
  const content = String(fileContents[target.fileName] || "");
  if (target.mode === "field") {
    return {
      complete: Boolean(parseMarkdownFieldValue(content, target.label)),
      currentValue: parseMarkdownFieldValue(content, target.label)
    };
  }
  const info = getMarkdownSectionInfo(content, target.section);
  return { complete: info.bullets.length > 0, currentValue: info.bullets.join("; ") };
}

function applyQuestionMaintenanceAnswer(target, answer, fileContents) {
  const normalizedAnswer = normalizeMemoryBulletValue(answer);
  if (!normalizedAnswer) {
    return { updated: false, fileContents, note: "Answer was empty." };
  }
  const nextContents = { ...fileContents };
  const existing = String(nextContents[target.fileName] || "");
  let updatedContent = existing;
  if (target.mode === "field") {
    updatedContent = updateMarkdownFieldValue(existing, target.label, normalizedAnswer);
  } else {
    updatedContent = upsertMarkdownSectionBullet(existing, target.section, normalizedAnswer, { replacePlaceholder: true });
  }
  if (updatedContent === existing) {
    return { updated: false, fileContents: nextContents, note: "Answer did not change the target file." };
  }
  nextContents[target.fileName] = updatedContent;
  return { updated: true, fileContents: nextContents, note: `Updated ${target.fileName}.` };
}

function chooseQuestionMaintenanceTarget(fileContents, state = {}) {
  const recentTargetKeys = new Set(
    Array.isArray(state.recentQuestionTargetKeys)
      ? state.recentQuestionTargetKeys.map((value) => String(value || "").trim()).filter(Boolean)
      : []
  );
  const incompleteTargets = [];
  for (const target of QUESTION_MAINTENANCE_TARGETS) {
    const targetState = getQuestionMaintenanceTargetState(target, fileContents);
    if (!targetState.complete) incompleteTargets.push(target);
  }
  const nextIncomplete = incompleteTargets.find((target) => !recentTargetKeys.has(target.key));
  if (nextIncomplete) return nextIncomplete;
  if (incompleteTargets.length) return incompleteTargets[0];
  const rotationIndex = Math.max(0, Number(state.questionCycleIndex || 0));
  const expansionTargets = QUESTION_MAINTENANCE_EXPANSIONS.filter((target) => !recentTargetKeys.has(target.key));
  const activeExpansions = expansionTargets.length ? expansionTargets : QUESTION_MAINTENANCE_EXPANSIONS;
  return activeExpansions[rotationIndex % activeExpansions.length] || activeExpansions[0] || null;
}

const MANIFEST = {
  schemaVersion: 1,
  startupPriority: 100,
  permissions: {
    routes: true,
    uiPanels: false,
    data: true,
    capabilities: [
      "memory:guidance-note",
      "memory:append-daily-note",
      "memory:append-lesson",
      "memory:query-lessons",
      "memory:record-question",
      "memory:answer-question",
      "memory:append-question-log",
      "memory:choose-question",
      "memory:apply-answer",
      "memory:question-targets",
      "memory:profile-files",
      "memory:ensure-scaffolding",
      "memory:paths",
      "memory:config",
      "memory:config:save"
    ],
    // Lessons from agent-runtime tasks (standard Genesis hooks): recorded when a task finishes,
    // offered to the next related task.
    hooks: ["queue:task-processed", "worker:prompt:build"],
    runtimeContext: [],
    tools: []
  },
  compatibility: { coreApiMin: "1.0.0", coreApiMax: "" },
  dependencies: { requiredCapabilities: [], optionalCapabilities: ["security:redact", "sandbox:read-file", "sandbox:write-file", "sandbox:append-file", "sandbox:exists", "sandbox:mkdir"] },
  security: { isolation: "inprocess" }
};

const DEFAULT_CONFIG = {
  // "local": files under this plugin's data directory. "sandbox": files inside the sandbox
  // container under sandboxRoot, through the sandbox plugin's file capabilities, so an agent
  // working in the sandbox reads and edits the same memory files.
  storage: "local",
  sandboxRoot: "",
  // Used in the scaffolded file headers ("the human <name> is helping").
  assistantName: ""
};

export default function createMemoryPlugin() {
  let api = null;
  let paths = null;
  let config = { ...DEFAULT_CONFIG };
  // Days whose scaffolding has been checked in this process (it checks ~9 files each time).
  const scaffolded = new Set();

  const useSandbox = () => config.storage === "sandbox" && Boolean(config.sandboxRoot);
  const pjoin = (...parts) => (useSandbox() ? path.posix.join(...parts) : path.join(...parts));

  function sandboxCall(name, args) {
    const handler = api.getCapability?.(name);
    if (typeof handler !== "function") throw new Error(`memory storage is "sandbox" but ${name} is not available`);
    return handler(args);
  }

  // File access for either storage mode.
  const store = {
    async readText(filePath) {
      if (!useSandbox()) return readTextOrEmpty(filePath);
      try {
        return String((await sandboxCall("sandbox:read-file", { filePath }))?.content || "");
      } catch {
        return "";
      }
    },
    async write(filePath, content) {
      if (!useSandbox()) {
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        return fs.writeFile(filePath, String(content ?? ""), "utf8");
      }
      await sandboxCall("sandbox:write-file", { filePath, content: String(content ?? "") });
    },
    async append(filePath, content) {
      if (!useSandbox()) return appendVolumeText(filePath, content);
      await sandboxCall("sandbox:append-file", { filePath, content: String(content ?? "") });
    },
    async exists(filePath) {
      if (!useSandbox()) return fileExists(filePath);
      return Boolean((await sandboxCall("sandbox:exists", { filePath }))?.exists);
    },
    async mkdir(dirPath) {
      if (!useSandbox()) return fs.mkdir(dirPath, { recursive: true });
      await sandboxCall("sandbox:mkdir", { filePath: dirPath });
    },
    async ensureFile(filePath, content) {
      if (await store.exists(filePath)) return;
      await store.write(filePath, content);
    }
  };

  async function loadConfig() {
    const stored = await api.data.readJson("config", null);
    config = { ...DEFAULT_CONFIG, ...(stored && typeof stored === "object" ? stored : {}) };
    paths = resolvePaths();
    return config;
  }

  async function saveConfig(patch = {}) {
    const next = { ...config };
    for (const key of Object.keys(DEFAULT_CONFIG)) {
      if (typeof patch?.[key] === "string") next[key] = patch[key].trim();
    }
    if (!["local", "sandbox"].includes(next.storage)) throw new Error(`storage must be "local" or "sandbox"`);
    if (next.storage === "sandbox" && !next.sandboxRoot.startsWith("/")) throw new Error("sandboxRoot must be an absolute container path");
    await api.data.writeJson("config", next);
    config = next;
    paths = resolvePaths();
    scaffolded.clear();
    return { ...config };
  }

  const assistantPhrase = () => (config.assistantName ? config.assistantName : "this assistant");

  function resolvePaths() {
    // api.data.path() always appends a .json extension and is meant for single files, but it
    // also gives us a real, collision-free per-plugin directory to anchor a whole tree under
    // (per the plugin contract: use path.dirname() on it to get a directory rather than a file).
    const workspaceRoot = useSandbox() ? config.sandboxRoot.replace(/\/+$/, "") : path.dirname(api.data.path("workspace/.touch"));
    const promptFilesRoot = pjoin(workspaceRoot, "prompt-files");
    const memoryDailyRoot = pjoin(workspaceRoot, "memory");
    const memoryQuestionsRoot = pjoin(workspaceRoot, "memory", "questions");
    return {
      workspaceRoot,
      promptFilesRoot,
      memoryDailyRoot,
      memoryQuestionsRoot,
      userPath: pjoin(promptFilesRoot, "USER.md"),
      memoryCuratedPath: pjoin(promptFilesRoot, "MEMORY.md"),
      personalPath: pjoin(promptFilesRoot, "PERSONAL.md"),
      repairLessonsPath: pjoin(promptFilesRoot, "LOOP-LESSONS.md"),
      successLessonsPath: pjoin(promptFilesRoot, "SUCCESS-LESSONS.md")
    };
  }

  function buildPromptMemoryGuidanceNote(now = Date.now()) {
    const dayKey = formatDayKey(now);
    return [
      `Persistent memory workspace: ${paths.workspaceRoot}`,
      `Prompt files: ${paths.promptFilesRoot}`,
      `Daily memory log: ${pjoin(paths.memoryDailyRoot, `${dayKey}.md`)}`,
      `Daily question log: ${pjoin(paths.memoryQuestionsRoot, `${dayKey}.md`)}`,
      `Curated memory: ${paths.memoryCuratedPath}`,
      `Personal memory: ${paths.personalPath}`,
      `User profile: ${paths.userPath}`,
      "If a user asks you to remember something, or you establish a lasting preference, workflow, or standing instruction, update the relevant memory file instead of relying on session memory."
    ].join("\n");
  }

  async function ensurePromptWorkspaceScaffolding(now = Date.now()) {
    const dayKey = formatDayKey(now);
    const cacheKey = `${paths.workspaceRoot}|${dayKey}`;
    if (scaffolded.has(cacheKey)) return;
    await scaffoldDay(dayKey);
    scaffolded.add(cacheKey);
  }

  async function scaffoldDay(dayKey) {
    await store.mkdir(paths.promptFilesRoot);
    await store.mkdir(paths.memoryDailyRoot);
    await store.mkdir(paths.memoryQuestionsRoot);
    await store.ensureFile(paths.userPath, [
      "# USER.md",
      "",
      `Core facts about the human ${assistantPhrase()} is helping.`,
      "",
      "## Identity",
      "",
      "- Name:",
      "- Preferred short name:",
      "- Timezone: Australia/Sydney",
      "",
      "## Ongoing Priorities",
      "",
      "-",
      "",
      "## Communication Preferences",
      "",
      "-",
      ""
    ].join("\n"));
    await store.ensureFile(paths.memoryCuratedPath, [
      "# MEMORY.md",
      "",
      config.assistantName ? `Curated long-term memory for ${config.assistantName}.` : "Curated long-term memory.",
      "",
      "## Stable Facts",
      "",
      "-",
      "",
      "## Preferences",
      "",
      "-",
      "",
      "## Ongoing Projects",
      "",
      "-",
      ""
    ].join("\n"));
    await store.ensureFile(paths.personalPath, [
      "# PERSONAL.md",
      "",
      "Private personal context, taste, and standing preferences that should persist over time.",
      "",
      "## Personal Preferences",
      "",
      "-",
      "",
      "## Relationships",
      "",
      "-",
      "",
      "## Standing Instructions",
      "",
      "-",
      ""
    ].join("\n"));
    await store.ensureFile(pjoin(paths.memoryDailyRoot, `${dayKey}.md`), [
      `# ${dayKey}`,
      "",
      "## Highlights",
      "",
      "-",
      "",
      "## Decisions",
      "",
      "-",
      ""
    ].join("\n"));
    await store.ensureFile(pjoin(paths.memoryQuestionsRoot, `${dayKey}.md`), [
      `# Question Log ${dayKey}`,
      "",
      "Daily record of incoming requests and the process codes they were attached to.",
      ""
    ].join("\n"));
  }

  async function readMaintenanceFileContents() {
    await ensurePromptWorkspaceScaffolding();
    const [userMd, memoryMd, personalMd] = await Promise.all([
      store.readText(paths.userPath),
      store.readText(paths.memoryCuratedPath),
      store.readText(paths.personalPath)
    ]);
    return { "USER.md": userMd, "MEMORY.md": memoryMd, "PERSONAL.md": personalMd };
  }

  // ---- daily notes / question log --------------------------------------

  async function appendDailyOperationalMemory(title, lines = [], now = Date.now()) {
    const heading = compactTaskText(String(title || "").replace(/\s+/g, " ").trim(), 220);
    const bodyLines = Array.isArray(lines)
      ? lines.map((line) => compactTaskText(String(line || "").replace(/\s+/g, " ").trim(), 260)).filter(Boolean)
      : [];
    if (!heading || !bodyLines.length) return;
    const dayKey = formatDayKey(now);
    await ensurePromptWorkspaceScaffolding(now);
    const logPath = pjoin(paths.memoryDailyRoot, `${dayKey}.md`);
    const entry = [
      "",
      `## Queue Maintenance ${formatTimeForUser(now)}`,
      `- Summary: ${heading}`,
      ...bodyLines.map((line) => `- ${line}`)
    ].join("\n");
    await store.append(logPath, `${entry}\n`);
  }

  async function appendDailyAssistantMemory(sectionTitle, title, lines = [], now = Date.now()) {
    const heading = compactTaskText(String(title || "").replace(/\s+/g, " ").trim(), 220);
    const bodyLines = Array.isArray(lines)
      ? lines.map((line) => compactTaskText(String(line || "").replace(/\s+/g, " ").trim(), 260)).filter(Boolean)
      : [];
    if (!heading || !bodyLines.length) return;
    const dayKey = formatDayKey(now);
    await ensurePromptWorkspaceScaffolding(now);
    const logPath = pjoin(paths.memoryDailyRoot, `${dayKey}.md`);
    const entry = [
      "",
      `## ${compactTaskText(String(sectionTitle || "Operational Memory"), 80)} ${formatTimeForUser(now)}`,
      `- Summary: ${heading}`,
      ...bodyLines.map((line) => `- ${line}`)
    ].join("\n");
    await store.append(logPath, `${entry}\n`);
  }

  async function appendDailyNote({ sectionTitle = "", title = "", lines = [], now = Date.now() } = {}) {
    if (String(sectionTitle || "").trim()) {
      return appendDailyAssistantMemory(sectionTitle, title, lines, now);
    }
    return appendDailyOperationalMemory(title, lines, now);
  }

  async function appendDailyQuestionLog({ message, sessionId = "Main", route = "", taskRefs = [], notes = "" } = {}) {
    const text = compactTaskText(String(message || "").replace(/\s+/g, " ").trim(), 280);
    if (!text) return;
    const now = Date.now();
    const dayKey = formatDayKey(now);
    await ensurePromptWorkspaceScaffolding(now);
    const logPath = pjoin(paths.memoryQuestionsRoot, `${dayKey}.md`);
    const processCodes = Array.isArray(taskRefs)
      ? taskRefs.map((task) => task?.codename || task?.id).filter(Boolean)
      : [];
    const entry = [
      "",
      `## ${formatTimeForUser(now)}`,
      `- Question: ${text}`,
      `- Session: ${String(sessionId || "Main").trim() || "Main"}`,
      `- Route: ${route || "unspecified"}`,
      `- Process codes: ${processCodes.join(", ") || "none"}`,
      notes ? `- Notes: ${compactTaskText(String(notes || "").replace(/\s+/g, " ").trim(), 280)}` : null
    ].filter(Boolean).join("\n");
    await store.append(logPath, `${entry}\n`);
  }

  // ---- lessons -----------------------------------------------------------

  async function appendSuccessLesson({
    timestamp = new Date().toISOString(),
    taskMessage = "",
    brainId = "",
    specialty = "",
    toolsUsed = [],
    changedFiles = 0
  } = {}) {
    try {
      const SUCCESS_CAP = 50;
      await store.mkdir(paths.promptFilesRoot);
      const compact = (s, n) => String(s || "").replace(/\s+/g, " ").slice(0, n).trim();
      const existing = await store.readText(paths.successLessonsPath);
      const fileHeader = "# Worker Success Patterns\n\nCompleted executions. Use these as examples of what worked.";
      const blocks = [];
      let current = [];
      for (const line of (existing || "").split("\n")) {
        if (line.startsWith("## ") && current.length) {
          blocks.push(current.join("\n").trim());
          current = [line];
        } else {
          current.push(line);
        }
      }
      if (current.length) blocks.push(current.join("\n").trim());
      const regularBlocks = blocks.filter((b) => b.startsWith("## "));
      const toolsUsedList = Array.isArray(toolsUsed) ? toolsUsed : [];
      const newEntry = [
        `## ${timestamp}`,
        compact(taskMessage, 200) ? `- Task: ${compact(taskMessage, 200)}` : "",
        brainId ? `- Brain: ${brainId}` : "",
        specialty ? `- Specialty: ${specialty}` : "",
        toolsUsedList.length ? `- Tools: ${toolsUsedList.slice(0, 6).join(", ")}` : "",
        changedFiles > 0 ? `- Changed files: ${changedFiles}` : "",
        ""
      ].filter(Boolean).join("\n");
      const pruned = [...regularBlocks, newEntry].slice(-SUCCESS_CAP);
      await store.write(paths.successLessonsPath, [fileHeader, ...pruned].filter(Boolean).join("\n") + "\n");
      return { appended: true };
    } catch (err) {
      return { appended: false, error: String(err?.message || err) };
    }
  }

  async function appendRepairLesson({
    timestamp = new Date().toISOString(),
    taskMessage = "",
    repeatedCalls = "",
    repairNote = ""
  } = {}) {
    try {
      const LESSONS_CAP = 100;
      await store.mkdir(paths.promptFilesRoot);
      const compact = (s, n) => String(s || "").replace(/\s+/g, " ").slice(0, n).trim();
      const existing = await store.readText(paths.repairLessonsPath);
      const fileHeader = "# Loop Repair Lessons\n\nPatterns that caused tool loop repairs. Avoid repeating these.";
      const blocks = [];
      let current = [];
      for (const line of (existing || "").split("\n")) {
        if (line.startsWith("## ") && current.length) {
          blocks.push(current.join("\n").trim());
          current = [line];
        } else {
          current.push(line);
        }
      }
      if (current.length) blocks.push(current.join("\n").trim());
      const permanentBlocks = blocks.filter((b) => b.startsWith("## PERMANENT RULE"));
      const regularBlocks = blocks.filter((b) => b.startsWith("## ") && !b.startsWith("## PERMANENT RULE"));
      const newStuckTool = String(compact(repeatedCalls, 300) || "").split(/[\s,]/)[0].toLowerCase();
      const newRepairPrefix = compact(repairNote, 40).toLowerCase();
      const recentWindow = regularBlocks.slice(-20);
      const isDuplicate = newStuckTool && newRepairPrefix && recentWindow.some((block) => {
        const stuckMatch = block.match(/^- Stuck on: (.+)$/m);
        const repairMatch = block.match(/^- Repair: (.{0,40})/m);
        const stuckTool = String(stuckMatch?.[1] || "").split(/[\s,]/)[0].toLowerCase();
        const repairPrefix = String(repairMatch?.[1] || "").toLowerCase().slice(0, 40);
        return stuckTool === newStuckTool && repairPrefix === newRepairPrefix;
      });
      if (isDuplicate) {
        return { appended: false, reason: "duplicate" };
      }
      const newEntry = [
        `## ${timestamp}`,
        compact(taskMessage, 200) ? `- Task: ${compact(taskMessage, 200)}` : "",
        compact(repeatedCalls, 300) ? `- Stuck on: ${compact(repeatedCalls, 300)}` : "",
        repairNote ? `- Repair: ${compact(repairNote, 200)}` : "",
        ""
      ].filter(Boolean).join("\n");
      const updatedRegular = [...regularBlocks, newEntry];
      const pruned = updatedRegular.length > LESSONS_CAP ? updatedRegular.slice(-LESSONS_CAP) : updatedRegular;
      const parts = [fileHeader, ...permanentBlocks, ...pruned].filter(Boolean);
      await store.write(paths.repairLessonsPath, parts.join("\n") + "\n");
      return { appended: true };
    } catch (err) {
      return { appended: false, error: String(err?.message || err) };
    }
  }

  async function appendLesson({ kind = "repair", ...rest } = {}) {
    const normalizedKind = String(kind || "repair").trim().toLowerCase();
    if (normalizedKind === "success") return appendSuccessLesson(rest);
    return appendRepairLesson(rest);
  }

  async function queryRepairLessons(keywords = []) {
    return queryLessonBlocks(paths.repairLessonsPath, keywords);
  }

  async function querySuccessLessons(keywords = []) {
    return queryLessonBlocks(paths.successLessonsPath, keywords);
  }

  async function queryLessonBlocks(lessonsPath, keywords = []) {
    const normalized = (Array.isArray(keywords) ? keywords : [])
      .map((k) => String(k || "").toLowerCase().trim())
      .filter((k) => k.length >= 4);
    if (!normalized.length) return [];
    try {
      const content = await store.readText(lessonsPath);
      const trimmed = String(content || "").trim();
      if (!trimmed) return [];
      const blocks = [];
      let current = [];
      for (const line of trimmed.split("\n")) {
        if (line.startsWith("## ") && current.length) {
          blocks.push(current.join("\n").trim());
          current = [line];
        } else {
          current.push(line);
        }
      }
      if (current.length) blocks.push(current.join("\n").trim());
      const scored = blocks
        .filter((b) => b.startsWith("## ") && !b.startsWith("## PERMANENT RULE"))
        .map((block) => {
          const lower = block.toLowerCase();
          const score = normalized.reduce((n, kw) => n + (lower.includes(kw) ? 1 : 0), 0);
          return { block, score };
        })
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score);
      return scored.slice(0, 3).map(({ block }) => block);
    } catch {
      return [];
    }
  }

  // ---- question maintenance -----------------------------------------------

  async function loadQuestionState() {
    return (await api.data.readJson("question-state", null)) || {
      recentQuestionTargetKeys: [],
      questionCycleIndex: 0,
      pending: null
    };
  }

  async function saveQuestionState(state) {
    await api.data.writeJson("question-state", state);
  }

  async function recordQuestion({ message, sessionId = "Main", route = "", taskRefs = [], notes = "", now = Date.now() } = {}) {
    await appendDailyQuestionLog({ message, sessionId, route, taskRefs, notes });
    const state = await loadQuestionState();
    const fileContents = await readMaintenanceFileContents();
    const target = chooseQuestionMaintenanceTarget(fileContents, state);
    if (!target) {
      return { logged: true, question: null, targetKey: null };
    }
    state.pending = { targetKey: target.key, question: target.question, fileName: target.fileName };
    await saveQuestionState(state);
    return { logged: true, question: target.question, targetKey: target.key, fileName: target.fileName };
  }

  async function answerQuestion({ targetKey = "", answer = "" } = {}) {
    const state = await loadQuestionState();
    const key = String(targetKey || "").trim() || state.pending?.targetKey || "";
    const target = ALL_QUESTION_MAINTENANCE_TARGETS.find((entry) => entry.key === key);
    if (!target) {
      throw new Error(`Unknown question maintenance target "${key || "(none pending)"}"`);
    }
    const fileContents = await readMaintenanceFileContents();
    const result = applyQuestionMaintenanceAnswer(target, answer, fileContents);
    if (result.updated) {
      await ensurePromptWorkspaceScaffolding();
      const targetPath = pjoin(paths.promptFilesRoot, target.fileName);
      await store.write(targetPath, result.fileContents[target.fileName]);
      state.recentQuestionTargetKeys = [key, ...(state.recentQuestionTargetKeys || []).filter((k) => k !== key)].slice(0, 6);
      state.questionCycleIndex = Number(state.questionCycleIndex || 0) + 1;
      if (state.pending?.targetKey === key) state.pending = null;
      await saveQuestionState(state);
    }
    return { updated: result.updated, note: result.note, fileName: target.fileName, targetKey: key };
  }

  // For a host that keeps its own question rotation (e.g. on its scheduler's task records):
  // pick the next target from given state, and write an answer without touching this plugin's
  // own rotation state.
  async function chooseQuestion({ recentQuestionTargetKeys = [], questionCycleIndex = 0, fileContents = null } = {}) {
    const contents = fileContents && typeof fileContents === "object" ? fileContents : await readMaintenanceFileContents();
    return chooseQuestionMaintenanceTarget(contents, { recentQuestionTargetKeys, questionCycleIndex }) || null;
  }

  async function applyAnswer({ targetKey = "", answer = "" } = {}) {
    const target = ALL_QUESTION_MAINTENANCE_TARGETS.find((entry) => entry.key === String(targetKey || "").trim());
    if (!target) throw new Error(`Unknown question maintenance target "${targetKey || "(none)"}"`);
    const fileContents = await readMaintenanceFileContents();
    const result = applyQuestionMaintenanceAnswer(target, answer, fileContents);
    if (result.updated) {
      await store.write(pjoin(paths.promptFilesRoot, target.fileName), `${String(result.fileContents[target.fileName] || "").replace(/\s+$/, "")}\n`);
    }
    return { updated: result.updated, note: result.note, fileName: target.fileName, targetKey: target.key };
  }

  async function profileFiles() {
    const contents = await readMaintenanceFileContents();
    return {
      files: contents,
      paths: { "USER.md": paths.userPath, "MEMORY.md": paths.memoryCuratedPath, "PERSONAL.md": paths.personalPath }
    };
  }

  function publicPaths() {
    return {
      storage: useSandbox() ? "sandbox" : "local",
      workspaceRoot: paths.workspaceRoot,
      promptFilesRoot: paths.promptFilesRoot,
      memoryDailyRoot: paths.memoryDailyRoot,
      memoryQuestionsRoot: paths.memoryQuestionsRoot,
      userPath: paths.userPath,
      memoryCuratedPath: paths.memoryCuratedPath,
      personalPath: paths.personalPath,
      repairLessonsPath: paths.repairLessonsPath,
      successLessonsPath: paths.successLessonsPath
    };
  }

  // ---- agent-runtime task lessons ----------------------------------------

  const STOP_WORDS = new Set(["this", "that", "with", "from", "have", "what", "which", "when", "where", "there", "their", "about", "please", "could", "would", "should", "does", "doesn", "read", "only", "change", "anything"]);

  function lessonKeywords(text = "") {
    return [...new Set(String(text || "").toLowerCase().match(/[a-z0-9][a-z0-9._-]{3,}/g) || [])]
      .filter((word) => !STOP_WORDS.has(word))
      .slice(0, 16);
  }

  function taskLessonsEnabled() {
    return api.getAppConfig?.()?.memory?.taskLessons !== false;
  }

  // Only agent-runtime task records (request + done/failed/interrupted); other hosts' task
  // shapes, such as Nova's, are left alone.
  function isAgentTask(task) {
    return Boolean(task && typeof task === "object" && task.request && ["done", "failed", "interrupted"].includes(task.status));
  }

  async function redactText(text) {
    const redactor = api.getCapability?.("security:redact");
    return typeof redactor === "function" ? String(await redactor({ text: String(text ?? "") }) ?? "") : String(text ?? "");
  }

  async function recordTaskLesson(task) {
    const actions = Array.isArray(task.actions) ? task.actions : [];
    const stoppedEarly = String(task.result?.stoppedEarly || "");
    const stuck = /consecutive tool errors|repeated|iterations|tool rounds|time budget/i.test(String(task.error || "")) || stoppedEarly;
    const taskMessage = await redactText(task.request);
    if (stuck) {
      const failing = actions.filter((action) => /^error:/i.test(String(action.result || ""))).slice(-3);
      const repeatedCalls = (failing.length ? failing : actions.slice(-3))
        .map((action) => `${action.tool} ${JSON.stringify(action.args || {}).slice(0, 80)}`).join(", ");
      return appendRepairLesson({ taskMessage, repeatedCalls: await redactText(repeatedCalls), repairNote: await redactText(stoppedEarly || task.error) });
    }
    if (task.status === "done" && actions.length) {
      return appendSuccessLesson({
        taskMessage,
        toolsUsed: [...new Set(actions.map((action) => action.tool))],
        changedFiles: actions.filter((action) => ["write_file", "edit_file"].includes(action.tool) && !/^error:/i.test(String(action.result || ""))).length
      });
    }
    return { appended: false, reason: "nothing to learn" };
  }

  async function lessonContext(request) {
    const keywords = lessonKeywords(request);
    const [repairs, successes] = await Promise.all([queryRepairLessons(keywords), querySuccessLessons(keywords)]);
    const parts = [];
    if (repairs.length) parts.push(`Earlier related tasks that got stuck (avoid repeating these):\n${repairs.slice(0, 2).join("\n\n")}`);
    if (successes.length) parts.push(`Earlier related tasks that succeeded, and the tools they used:\n${successes.slice(0, 2).join("\n\n")}`);
    return parts.join("\n\n");
  }

  return {
    id: "memory",
    name: "Prompt Memory",
    version: "0.3.0",
    description: "Markdown-backed prompt memory: USER/MEMORY/PERSONAL profile files, daily operational and question logs, a repair/success lesson journal, and a question-maintenance rotation for filling in memory gaps.",
    manifest: MANIFEST,

    async init(pluginApi) {
      api = pluginApi;
      await loadConfig();
      // With sandbox storage the sandbox plugin may not be up yet; scaffolding also runs on first use.
      await ensurePromptWorkspaceScaffolding().catch(() => {});

      api.provideCapability("memory:guidance-note", async ({ now } = {}) => buildPromptMemoryGuidanceNote(now));
      api.provideCapability("memory:append-daily-note", async (args = {}) => appendDailyNote(args));
      api.provideCapability("memory:append-lesson", async (args = {}) => appendLesson(args));
      api.provideCapability("memory:query-lessons", async ({ keywords, kind } = {}) => (
        String(kind || "").toLowerCase() === "success" ? querySuccessLessons(keywords) : queryRepairLessons(keywords)
      ));
      api.provideCapability("memory:record-question", async (args = {}) => recordQuestion(args));
      api.provideCapability("memory:answer-question", async (args = {}) => answerQuestion(args));
      api.provideCapability("memory:append-question-log", async (args = {}) => appendDailyQuestionLog(args));
      api.provideCapability("memory:choose-question", async (args = {}) => chooseQuestion(args));
      api.provideCapability("memory:apply-answer", async (args = {}) => applyAnswer(args));
      api.provideCapability("memory:question-targets", async () => ({ targets: QUESTION_MAINTENANCE_TARGETS, expansions: QUESTION_MAINTENANCE_EXPANSIONS }));
      api.provideCapability("memory:profile-files", async () => profileFiles());
      api.provideCapability("memory:ensure-scaffolding", async ({ now } = {}) => {
        await ensurePromptWorkspaceScaffolding(now || Date.now());
        return publicPaths();
      });
      api.provideCapability("memory:paths", async () => publicPaths());
      api.provideCapability("memory:config", async () => ({ ...config }));
      api.provideCapability("memory:config:save", async (patch = {}) => saveConfig(patch));

      if (typeof api.addHook === "function") {
        api.addHook("queue:task-processed", async (payload = {}) => {
          try {
            if (taskLessonsEnabled() && isAgentTask(payload.task)) await recordTaskLesson(payload.task);
          } catch {
            // Lessons are advisory; never fail the task pipeline.
          }
          return payload;
        });
        api.addHook("worker:prompt:build", async (payload = {}) => {
          try {
            if (!taskLessonsEnabled() || !payload.task?.request || !Array.isArray(payload.contextMessages)) return payload;
            const text = await lessonContext(payload.task.request);
            return text ? { ...payload, contextMessages: [...payload.contextMessages, { content: text }] } : payload;
          } catch {
            return payload;
          }
        });
      }
    },

    async registerRoutes({ app }) {
      app.get("/api/memory/guidance-note", async (_req, res) => {
        try {
          res.json({ ok: true, note: buildPromptMemoryGuidanceNote() });
        } catch (err) {
          res.status(500).json({ ok: false, error: String(err?.message || err || "failed to build guidance note") });
        }
      });

      app.get("/api/memory/files/:name", async (req, res) => {
        try {
          const name = String(req.params?.name || "");
          const allowed = { "USER.md": paths.userPath, "MEMORY.md": paths.memoryCuratedPath, "PERSONAL.md": paths.personalPath };
          const filePath = allowed[name];
          if (!filePath) {
            return res.status(404).json({ ok: false, error: `Unknown memory file "${name}". Expected one of ${Object.keys(allowed).join(", ")}.` });
          }
          await ensurePromptWorkspaceScaffolding();
          res.json({ ok: true, name, content: await store.readText(filePath) });
        } catch (err) {
          res.status(500).json({ ok: false, error: String(err?.message || err || "failed to read memory file") });
        }
      });

      app.get("/api/memory/daily/:day?", async (req, res) => {
        try {
          const day = isValidDayKey(req.params?.day) ? req.params.day : formatDayKey();
          await ensurePromptWorkspaceScaffolding();
          const content = await store.readText(pjoin(paths.memoryDailyRoot, `${day}.md`));
          res.json({ ok: true, day, content });
        } catch (err) {
          res.status(500).json({ ok: false, error: String(err?.message || err || "failed to read daily memory log") });
        }
      });

      app.get("/api/memory/questions/:day?", async (req, res) => {
        try {
          const day = isValidDayKey(req.params?.day) ? req.params.day : formatDayKey();
          await ensurePromptWorkspaceScaffolding();
          const content = await store.readText(pjoin(paths.memoryQuestionsRoot, `${day}.md`));
          res.json({ ok: true, day, content });
        } catch (err) {
          res.status(500).json({ ok: false, error: String(err?.message || err || "failed to read question log") });
        }
      });

      app.get("/api/memory/lessons", async (req, res) => {
        try {
          const keywordsParam = String(req.query?.keywords || "").trim();
          if (keywordsParam) {
            const matches = await queryRepairLessons(keywordsParam.split(",").map((k) => k.trim()).filter(Boolean));
            return res.json({ ok: true, keywords: keywordsParam, matches });
          }
          await ensurePromptWorkspaceScaffolding();
          const [repair, success] = await Promise.all([
            store.readText(paths.repairLessonsPath),
            store.readText(paths.successLessonsPath)
          ]);
          res.json({ ok: true, repairLessons: repair, successLessons: success });
        } catch (err) {
          res.status(500).json({ ok: false, error: String(err?.message || err || "failed to read lessons") });
        }
      });

      app.post("/api/memory/lessons", async (req, res) => {
        try {
          res.json({ ok: true, ...(await appendLesson(req.body || {})) });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to append lesson") });
        }
      });

      app.post("/api/memory/daily-note", async (req, res) => {
        try {
          await appendDailyNote(req.body || {});
          res.json({ ok: true });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to append daily note") });
        }
      });

      app.post("/api/memory/questions", async (req, res) => {
        try {
          res.json({ ok: true, ...(await recordQuestion(req.body || {})) });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to record question") });
        }
      });

      app.post("/api/memory/questions/answer", async (req, res) => {
        try {
          res.json({ ok: true, ...(await answerQuestion(req.body || {})) });
        } catch (err) {
          res.status(400).json({ ok: false, error: String(err?.message || err || "failed to answer question") });
        }
      });
    }
  };
}
