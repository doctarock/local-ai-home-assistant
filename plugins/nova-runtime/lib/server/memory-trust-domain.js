// Trust records and prompt memory for Nova.
//
// Trust: the record normalizers are Genesis's (genesis-runtime/compat/trust), bound to Nova's
// hashRef; the policy (sender matching, the mail command prefix, per-level permissions) is the
// nova-identity plugin's, reached through context.getIdentity().
//
// Prompt memory: the catalog "memory" plugin, with storage "sandbox" rooted at Nova's container
// workspace, so the worker's tools, Nova and the plugin all see the same files
// (prompt-files/USER.md, MEMORY.md, PERSONAL.md, LOOP-LESSONS.md, SUCCESS-LESSONS.md,
// memory/<day>.md, memory/questions/<day>.md). Nova adds its own files on top: MAIL-RULES.md,
// TODAY.md, the memory README, memory/personal and memory/briefings day files, and the move of
// prompt files and projects from the old workspace layout. Also Nova's own: the guidance note
// (plain text over the same container paths), replaying the queue maintenance log into the day
// log, and adding high-scoring retrieval hits to lesson lookups.
import * as trust from "genesis-runtime/compat/trust";

const MEMORY_UNAVAILABLE = "Prompt memory is unavailable: the catalog memory plugin is not loaded.";

export function createMemoryTrustDomain(context = {}) {
  const trustOptions = () => ({ hashRef: context.hashRef, compactTaskText: context.compactTaskText });

  // ---- trust ----

  const normalizeEmailTrustSource = (entry = {}, index = 0) => trust.normalizeEmailTrustSource(entry, index, trustOptions());
  const normalizePhoneTrustSource = (entry = {}, index = 0) => trust.normalizePhoneTrustSource(entry, index, trustOptions());
  const normalizeVoiceTrustProfile = (entry = {}, index = 0) => trust.normalizeVoiceTrustProfile(entry, index, trustOptions());
  const normalizeCombinedTrustRecord = (entry = {}, index = 0) => trust.normalizeCombinedTrustRecord(entry, index, trustOptions());
  const mergeTrustRecord = (target = {}, incoming = {}, index = 0) => trust.mergeTrustRecord(target, incoming, index, trustOptions());
  const upsertTrustRecord = (records = [], entry = {}, index = 0) => { trust.upsertTrustRecord(records, entry, index, trustOptions()); };
  const trustRecordsToEmailSources = (records = []) => trust.trustRecordsToEmailSources(records, trustOptions());
  const trustRecordsToPhoneSources = (records = []) => trust.trustRecordsToPhoneSources(records, trustOptions());
  const trustRecordsToVoiceProfiles = (records = []) => trust.trustRecordsToVoiceProfiles(records, trustOptions());
  const normalizeAppTrustConfig = (input = {}, options = {}) => trust.normalizeAppTrustConfig(input, { ...trustOptions(), ...options });
  const normalizeSourceIdentityRecord = (value = {}, options = {}) => trust.normalizeSourceIdentityRecord(value, { ...trustOptions(), ...options });

  // The trust policy is the nova-identity plugin's (plugins/nova-identity/lib/trust.js), attached
  // through "nova:identity:attach". Without it: the records still normalize, but every sender is
  // unknown, no mail command is recognised, and the unknown-level policy (no replies, the user
  // decides) applies.
  const identityTrust = () => context.getIdentity?.()?.trust || null;
  const UNKNOWN_POLICY = Object.freeze({ trustLevel: "unknown", canExecuteCommands: false, canRespond: false, canShareConfidential: false, requiresUserDecision: true, replyMode: "none" });

  function getAppTrustConfig() {
    const attached = identityTrust();
    if (attached) return attached.getAppTrustConfig();
    return normalizeAppTrustConfig(context.getObserverConfig()?.app?.trust, {
      voiceProfiles: Array.isArray(context.getVoicePatternStore()?.profiles) ? context.getVoicePatternStore().profiles : []
    });
  }

  function getTrustedEmailSourceRecords() {
    return identityTrust()?.getTrustedEmailSourceRecords() || [];
  }

  function findMatchingEmailTrustSource(args = {}) {
    return identityTrust()?.findMatchingEmailTrustSource(args) || null;
  }

  function assessEmailSourceIdentity({ fromName = "", fromAddress = "" } = {}) {
    const attached = identityTrust();
    if (attached) return attached.assessEmailSourceIdentity({ fromName, fromAddress });
    const email = String(fromAddress || "").trim().toLowerCase();
    return { kind: "email", label: String(fromName || "").trim() || email || "Unknown sender", email, sourceId: "", matchedBy: "", trustLevel: "unknown" };
  }

  function inspectMailCommand(message = {}) {
    return identityTrust()?.inspectMailCommand(message) || { detected: false, text: "" };
  }

  function getSourceTrustPolicy(level = "unknown") {
    const attached = identityTrust();
    return attached ? attached.getSourceTrustPolicy(level) : { ...UNKNOWN_POLICY };
  }

  function sanitizeTrustRecordForConfig(entry = {}, index = 0) {
    return identityTrust()?.sanitizeTrustRecordForConfig(entry, index) || { ...normalizeCombinedTrustRecord(entry, index), signature: [] };
  }

  // ---- prompt memory (catalog memory plugin) ----

  const desiredMemoryConfig = () => ({ storage: "sandbox", sandboxRoot: context.observerContainerWorkspaceRoot, assistantName: "Nova" });
  let pushedMemoryConfig = "";
  let warnedUnavailable = false;

  // Returns the capability, after pushing Nova's storage settings when they changed; null (and a
  // warning, once) without the memory plugin.
  async function memoryCapability(name) {
    const handler = context.getCapability?.(name);
    const save = context.getCapability?.("memory:config:save");
    if (typeof handler !== "function" || typeof save !== "function") {
      if (!warnedUnavailable) {
        warnedUnavailable = true;
        console.warn(`[nova] ${MEMORY_UNAVAILABLE}`);
      }
      return null;
    }
    const desired = desiredMemoryConfig();
    const key = JSON.stringify(desired);
    if (key !== pushedMemoryConfig) {
      await save(desired);
      pushedMemoryConfig = key;
    }
    return handler;
  }

  async function callMemory(name, args = {}, fallback = undefined) {
    const handler = await memoryCapability(name);
    return handler ? handler(args) : fallback;
  }

  async function syncMemoryConfig() {
    return Boolean(await memoryCapability("memory:config"));
  }

  function buildPromptMemoryGuidanceNote(now = Date.now()) {
    const dayKey = context.formatDayKey(now);
    const root = context.observerContainerWorkspaceRoot;
    const promptFilesRoot = `${root}/prompt-files`;
    return [
      `Persistent memory workspace: ${root}`,
      `Prompt files: ${promptFilesRoot}`,
      `Daily memory log: ${root}/memory/${dayKey}.md`,
      `Daily question log: ${root}/memory/questions/${dayKey}.md`,
      `Daily personal notes: ${root}/memory/personal/${dayKey}.md`,
      `Daily briefing archive: ${root}/memory/briefings/${dayKey}.md`,
      `Current daily briefing: ${promptFilesRoot}/TODAY.md`,
      `Curated memory: ${promptFilesRoot}/MEMORY.md`,
      `Personal memory: ${promptFilesRoot}/PERSONAL.md`,
      `User profile: ${promptFilesRoot}/USER.md`,
      "If a user asks you to remember something, or you establish a lasting preference, workflow, or standing instruction, update the relevant memory file instead of relying on session memory."
    ].join("\n");
  }

  // Prompt files that once sat at the workspace root, and project folders that were not yet
  // under projects/, move to their current places (old Nova deployments).
  async function migrateLegacyLayout() {
    const { fs, path } = context;
    const root = context.observerContainerWorkspaceRoot;
    const legacyPromptFiles = [
      ["AGENTS.md", path.join(context.promptFilesRoot, "AGENTS.md")],
      ["USER.md", context.promptUserPath],
      ["MEMORY.md", context.promptMemoryCuratedPath],
      ["PERSONAL.md", context.promptPersonalPath],
      ["MAIL-RULES.md", context.promptMailRulesPath],
      ["SOUL.md", path.join(context.promptFilesRoot, "SOUL.md")],
      ["TODAY.md", context.promptTodayBriefingPath],
      ["TOOLS.md", path.join(context.promptFilesRoot, "TOOLS.md")]
    ];
    for (const [fileName, nextPath] of legacyPromptFiles) {
      const legacyPath = path.join(root, fileName);
      if (!(await fs.access(legacyPath).then(() => true).catch(() => false))) continue;
      if (!(await fs.access(nextPath).then(() => true).catch(() => false))) {
        await fs.rename(legacyPath, nextPath).catch(async () => {
          await fs.writeFile(nextPath, await fs.readFile(legacyPath, "utf8"), "utf8");
          await fs.rm(legacyPath, { force: true });
        });
      } else {
        await fs.rm(legacyPath, { force: true });
      }
    }
    const rootEntries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    const blockedProjectDirs = new Set(["memory", "prompt-files", "projects", "skills"]);
    for (const entry of rootEntries) {
      if (!entry?.isDirectory?.()) continue;
      const entryName = String(entry.name || "").trim();
      if (!entryName || entryName.startsWith(".") || blockedProjectDirs.has(entryName)) continue;
      const candidatePath = path.join(root, entryName);
      const isProject = await fs.access(path.join(candidatePath, ".observer-project.json")).then(() => true).catch(async () => (
        await fs.access(path.join(candidatePath, "PROJECT-TODO.md")).then(() => true).catch(() =>
          fs.access(path.join(candidatePath, "PROJECT-ROLE-TASKS.md")).then(() => true).catch(() => false)
        )
      ));
      if (!isProject) continue;
      const targetPath = path.join(context.promptProjectsRoot, entryName);
      if (await fs.access(targetPath).then(() => true).catch(() => false)) continue;
      await fs.rename(candidatePath, targetPath).catch(() => null);
    }
  }

  let legacyLayoutChecked = false;
  const scaffoldedDays = new Set();

  async function ensurePromptWorkspaceScaffolding(now = Date.now()) {
    const dayKey = context.formatDayKey(now);
    // The catalog's USER/MEMORY/PERSONAL files and memory/ day logs (it caches per day too).
    await callMemory("memory:ensure-scaffolding", { now });
    if (scaffoldedDays.has(dayKey)) return;
    const { fs, path } = context;
    await fs.mkdir(context.promptProjectsRoot, { recursive: true });
    await fs.mkdir(context.promptMemoryPersonalDailyRoot, { recursive: true });
    await fs.mkdir(context.promptMemoryBriefingsRoot, { recursive: true });
    if (!legacyLayoutChecked) {
      await migrateLegacyLayout();
      legacyLayoutChecked = true;
    }
    await context.ensureVolumeFile(context.promptMailRulesPath, [
      "# MAIL-RULES.md",
      "",
      "Standing email-management rules, inbox preferences, and durable mail-handling instructions for Nova.",
      "",
      "## Standing Rules",
      "",
      "-",
      "",
      "## Sender Preferences",
      "",
      "-",
      "",
      "## Escalation Preferences",
      "",
      "-",
      ""
    ].join("\n"));
    await context.ensureVolumeFile(context.promptMemoryReadmePath, [
      "# Memory Layout",
      "",
      "- `prompt-files/*.md` -> curated prompt documents for the agent workspace",
      "- `projects/*` -> active project workspaces for the agent",
      "- `memory/YYYY-MM-DD.md` -> daily operational notes",
      "- `memory/questions/YYYY-MM-DD.md` -> daily question and process-code log",
      "- `memory/personal/YYYY-MM-DD.md` -> daily personal/private notes worth revisiting",
      "- `memory/briefings/YYYY-MM-DD.md` -> daily native briefing assembled from indexed documents and activity",
      "- `prompt-files/MEMORY.md` -> curated long-term memory",
      "- `prompt-files/MAIL-RULES.md` -> standing email-management rules and inbox preferences",
      "- `prompt-files/PERSONAL.md` -> persistent personal context and preferences",
      "- `prompt-files/USER.md` -> user profile and stable human context",
      "- `prompt-files/TODAY.md` -> current daily briefing",
      ""
    ].join("\n"));
    await context.ensureVolumeFile(context.promptTodayBriefingPath, ["# Daily Briefing", "", "No briefing has been generated yet.", ""].join("\n"));
    await context.ensureVolumeFile(path.join(context.promptMemoryPersonalDailyRoot, `${dayKey}.md`), [
      `# Personal Notes ${dayKey}`,
      "",
      "Daily personal notes, preferences, and relationship context worth retaining.",
      ""
    ].join("\n"));
    await context.ensureVolumeFile(path.join(context.promptMemoryBriefingsRoot, `${dayKey}.md`), [
      `# Daily Briefing ${dayKey}`,
      "",
      "No briefing has been generated yet.",
      ""
    ].join("\n"));
    await context.saveDocumentRulesState?.();
    scaffoldedDays.add(dayKey);
  }

  async function appendDailyQuestionLog({ message, sessionId = "Main", route = "", taskRefs = [], notes = "" } = {}) {
    await ensurePromptWorkspaceScaffolding();
    const refs = (Array.isArray(taskRefs) ? taskRefs : []).map((task) => ({ id: task?.id, codename: task?.codename }));
    await callMemory("memory:append-question-log", { message, sessionId, route, taskRefs: refs, notes });
  }

  async function appendDailyOperationalMemory(title, lines = [], now = Date.now()) {
    await ensurePromptWorkspaceScaffolding(now);
    await callMemory("memory:append-daily-note", { title, lines, now });
  }

  async function appendDailyAssistantMemory(sectionTitle, title, lines = [], now = Date.now()) {
    await ensurePromptWorkspaceScaffolding(now);
    await callMemory("memory:append-daily-note", { sectionTitle: sectionTitle || "Operational Memory", title, lines, now });
  }

  // Replays recent Closed/Advanced/Archived entries from Nova's queue maintenance log into
  // today's memory log (once each).
  async function backfillRecentMaintenanceMemory(limit = 12) {
    try {
      const raw = await context.fs.readFile(context.queueMaintenanceLogPath, "utf8");
      const sections = raw
        .split(/^## /m)
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .map((chunk) => {
          const lines = chunk.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
          const stampText = lines.shift() || "";
          const title = lines.shift() || "";
          const details = lines.filter((line) => line.startsWith("- ")).map((line) => line.slice(2).trim()).filter(Boolean);
          return { stampText, title, details };
        })
        .filter((entry) => entry.title && entry.details.length)
        .filter((entry) => entry.details.some((line) => /^(Closed|Advanced|Archived)\b/i.test(line)));
      if (!sections.length) return 0;
      const now = Date.now();
      await ensurePromptWorkspaceScaffolding(now);
      const dailyPath = context.path.join(context.promptMemoryDailyRoot, `${context.formatDayKey(now)}.md`);
      let dailyContent = await context.fs.readFile(dailyPath, "utf8").catch(() => "");
      let appended = 0;
      for (const entry of sections.slice(-Math.max(1, limit))) {
        if (dailyContent.includes(`- Summary: ${entry.title}`)) continue;
        const stampAt = Number.isFinite(Date.parse(entry.stampText)) ? Date.parse(entry.stampText) : now;
        await appendDailyOperationalMemory(entry.title, entry.details, stampAt);
        dailyContent += `\n- Summary: ${entry.title}\n`;
        appended += 1;
      }
      return appended;
    } catch {
      return 0;
    }
  }

  // Repair lessons matching the keywords, plus closely matching workspace documents.
  async function queryRepairLessons(keywords = []) {
    const normalized = (Array.isArray(keywords) ? keywords : [])
      .map((keyword) => String(keyword || "").toLowerCase().trim())
      .filter((keyword) => keyword.length >= 4);
    if (!normalized.length) return [];
    const results = [...(await callMemory("memory:query-lessons", { keywords: normalized, kind: "repair" }, []).catch(() => []) || [])];
    if (typeof context.searchChunks === "function") {
      try {
        const found = await context.searchChunks(normalized.slice(0, 8).join(" "), {}, { limit: 3, syncBeforeSearch: false });
        const lines = (Array.isArray(found?.matches) ? found.matches : [])
          .filter((match) => Number(match?.score || 0) >= 0.6)
          .map((match) => {
            const payload = match.payload || {};
            const source = String(payload.relative_path || payload.source_path || payload.doc_id || "").trim();
            const preview = String(payload.text || "").replace(/\s+/g, " ").slice(0, 280).trim();
            return source ? `- [${source}]: ${preview}` : `- ${preview}`;
          })
          .filter(Boolean);
        if (lines.length) results.push(`## Relevant workspace context\n${lines.join("\n")}`);
      } catch {
        // Retrieval is optional here.
      }
    }
    return results;
  }

  async function appendSuccessLesson(lesson = {}) {
    await callMemory("memory:append-lesson", { ...lesson, kind: "success" }).catch(() => null);
  }

  async function appendRepairLesson(lesson = {}) {
    await callMemory("memory:append-lesson", { ...lesson, kind: "repair" }).catch(() => null);
  }

  // Question maintenance: the rotation state lives on Nova's scheduler tasks.
  async function applyQuestionMaintenanceAnswer({ targetKey = "", answer = "" } = {}) {
    return callMemory("memory:apply-answer", { targetKey, answer }, { updated: false, note: MEMORY_UNAVAILABLE });
  }

  async function chooseQuestionMaintenanceTarget({ recentQuestionTargetKeys = [], questionCycleIndex = 0 } = {}) {
    return callMemory("memory:choose-question", { recentQuestionTargetKeys, questionCycleIndex }, null);
  }

  return {
    // prompt memory
    appendDailyAssistantMemory,
    appendDailyOperationalMemory,
    appendDailyQuestionLog,
    appendRepairLesson,
    appendSuccessLesson,
    applyQuestionMaintenanceAnswer,
    backfillRecentMaintenanceMemory,
    buildPromptMemoryGuidanceNote,
    chooseQuestionMaintenanceTarget,
    ensurePromptWorkspaceScaffolding,
    queryRepairLessons,
    syncMemoryConfig,
    // trust
    assessEmailSourceIdentity,
    defaultAppTrustConfig: trust.defaultAppTrustConfig,
    describeSourceTrust: trust.describeSourceTrust,
    findMatchingEmailTrustSource,
    findMatchingTrustRecordIndex: trust.findMatchingTrustRecordIndex,
    getAppTrustConfig,
    getSourceTrustPolicy,
    getTrustedEmailSourceRecords,
    getTrustLevelRank: trust.getTrustLevelRank,
    hasCombinedTrustRecordData: trust.hasCombinedTrustRecordData,
    inspectMailCommand,
    isTrustLevelAtLeast: trust.isTrustLevelAtLeast,
    mergeTrustNotes: trust.mergeTrustNotes,
    mergeTrustRecord,
    normalizeAppTrustConfig,
    normalizeCombinedTrustRecord,
    normalizeEmailTrustSource,
    normalizePhoneNumber: trust.normalizePhoneNumber,
    normalizePhoneTrustSource,
    normalizeSourceIdentityRecord,
    normalizeTrustAliasList: trust.normalizeTrustAliasList,
    normalizeTrustLevel: trust.normalizeTrustLevel,
    normalizeTrustPhoneNumberList: trust.normalizeTrustPhoneNumberList,
    normalizeTrustSignature: trust.normalizeTrustSignature,
    normalizeVoiceTrustProfile,
    sanitizeTrustRecordForConfig,
    trustLevelLabel: trust.trustLevelLabel,
    trustRecordsToEmailSources,
    trustRecordsToPhoneSources,
    trustRecordsToVoiceProfiles,
    upsertTrustRecord
  };
}
