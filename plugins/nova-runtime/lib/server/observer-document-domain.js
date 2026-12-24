// Nova's documents on top of the catalog retrieval plugin.
//
// The engine (normalizing files including PDF and email, the summary-level document index with
// due dates, actions, watch terms and important people, Qdrant chunk indexing and search) lives in
// the catalog "retrieval" plugin. This module keeps what is Nova's own:
//   - which folders are scanned (observer output and attachments) and Nova's document rules,
//     pushed to retrieval:config:save before each call whenever they changed
//   - the daily briefing written into the prompt files (TODAY.md, memory/briefings/<day>.md)
//   - the chat phrasings that mean "search my documents"
//   - read_document (files inside the sandbox, or URLs) and attachment images for vision brains
//   - telling generated observer artifacts apart from real documents
//
// Without the retrieval plugin, document features report that they are unavailable.

const RETRIEVAL_UNAVAILABLE = "Document retrieval is unavailable: the catalog retrieval plugin is not loaded.";

export function createObserverDocumentDomain(options = {}) {
  const {
    buildChunkedTextPayload = (text = "", _args = {}) => ({ content: String(text || ""), chunk: null }),
    ensurePromptWorkspaceScaffolding = async () => {},
    formatDayKey = (value = Date.now()) => new Date(value).toISOString().slice(0, 10),
    getCapability = () => null,
    getDocumentRulesState = () => ({}),
    getRetrievalConfig = () => ({}),
    observerAttachmentsRoot = "",
    observerOutputRoot = "",
    pathModule = null,
    promptMemoryBriefingsRoot = "",
    promptTodayBriefingPath = "",
    readContainerFileBuffer = async () => ({ contentBase64: "", size: 0 }),
    resolveToolPath = (value = "") => String(value || ""),
    workspaceRoot = "",
    writeVolumeText = async () => {},
    fetchImpl = (...args) => fetch(...args)
  } = options;

  const capability = (name) => {
    const handler = getCapability(name);
    return typeof handler === "function" ? handler : null;
  };

  // ---- configuration pushed to the retrieval plugin ----

  // Observer output is wherever the host put it (runtime-data/output in v2), not only folders
  // named "observer-output" as in the old layout.
  const outputRootPrefix = observerOutputRoot
    ? `${String(observerOutputRoot).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()}/`
    : "";

  const listOf = (value) => (Array.isArray(value) ? value.map((entry) => String(entry || "").trim()).filter(Boolean) : []);

  function desiredRetrievalConfig() {
    const rules = getDocumentRulesState() || {};
    const retrieval = getRetrievalConfig() || {};
    return {
      qdrantUrl: String(retrieval.qdrantUrl || ""),
      collectionName: String(retrieval.collectionName || ""),
      qdrantApiKeyHandle: String(retrieval.apiKeyHandle || ""),
      qdrantApiKeyEnv: "QDRANT_API_KEY",
      workspaceKey: `observer:${String(workspaceRoot || "").replaceAll("\\", "/").toLowerCase()}`,
      roots: [
        { id: "output", rootPath: observerOutputRoot, maxDepth: 6, limit: 260 },
        { id: "attachments", rootPath: observerAttachmentsRoot, maxDepth: 5, limit: 120 }
      ].filter((root) => root.rootPath),
      rules: {
        watchTerms: listOf(rules.watchTerms),
        importantPeople: listOf(rules.importantPeople),
        // Project backups are Nova's own snapshots (see isGeneratedObserverArtifactPath), not documents.
        ignoredPathTerms: ["/project-backups/", ...listOf(rules.ignoredPathTerms)],
        ignoredFileNamePatterns: listOf(rules.ignoredFileNamePatterns),
        // Attachments the user sent are always worth surfacing; observer exports are reports.
        preferredPathTerms: ["/observer-attachments/", ...listOf(rules.preferredPathTerms)],
        deprioritizedPathTerms: ["/observer-output/", ...(outputRootPrefix ? [outputRootPrefix] : [])]
      }
    };
  }

  let pushedConfig = "";
  async function retrievalCapability(name) {
    const handler = capability(name);
    const save = capability("retrieval:config:save");
    if (!handler || !save) return null;
    const desired = desiredRetrievalConfig();
    const key = JSON.stringify(desired);
    if (key !== pushedConfig) {
      await save(desired);
      pushedConfig = key;
    }
    return handler;
  }


  // ---- normalization and read_document ----

  async function normalizeDocumentContent({ buffer, sourceLabel = "", contentType = "", sourceName = "" } = {}) {
    const normalize = capability("document:normalize");
    if (!normalize) throw new Error(RETRIEVAL_UNAVAILABLE);
    const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(String(buffer || ""), "utf8");
    return normalize({ contentBase64: bytes.toString("base64"), sourceLabel, sourceName, contentType });
  }

  function buildDocumentToolResponse({ sourceLabel = "", sourceName = "", contentType = "", normalized, args = {}, extra = {} } = {}) {
    const chunked = buildChunkedTextPayload(normalized?.text || "", args);
    return {
      source: sourceLabel || sourceName || "(unknown)",
      kind: normalized?.kind || "text",
      contentType: normalized?.contentType || contentType || "",
      content: chunked.content,
      chunk: chunked.chunk,
      warnings: Array.isArray(normalized?.warnings) ? normalized.warnings : [],
      ...(normalized?.pages ? { pages: normalized.pages } : {}),
      ...extra
    };
  }

  async function toolReadDocument(args = {}, context = {}) {
    const rawTarget = String(args.target || args.filePath || args.filepath || args.file || args.filename || "").trim();
    const sourcePath = String(args.path || (!/^https?:\/\//i.test(rawTarget) ? rawTarget : "") || "").trim();
    const sourceUrl = String(args.url || (/^https?:\/\//i.test(rawTarget) ? rawTarget : "") || "").trim();
    if (!sourcePath && !sourceUrl) throw new Error("path or url is required");
    if (sourcePath && sourceUrl) throw new Error("provide either path or url, not both");
    if (sourcePath) {
      const target = resolveToolPath(sourcePath);
      const file = await readContainerFileBuffer(target);
      const sourceName = pathModule.posix.basename(target);
      const normalized = await normalizeDocumentContent({
        buffer: Buffer.from(String(file.contentBase64 || ""), "base64"),
        sourceLabel: target,
        sourceName,
        contentType: String(args.contentType || "")
      });
      return buildDocumentToolResponse({
        sourceLabel: target, sourceName, contentType: String(args.contentType || ""), normalized, args,
        extra: { path: target, size: Number(file.size || 0) }
      });
    }
    if (!context.internetEnabled) throw new Error("internet access is disabled for this task");
    const response = await fetchImpl(sourceUrl, { headers: { "user-agent": "nova-observer/1.0" } });
    const buffer = Buffer.from(await response.arrayBuffer());
    const contentType = response.headers.get("content-type") || "";
    const normalized = await normalizeDocumentContent({
      buffer,
      sourceLabel: sourceUrl,
      sourceName: sourceUrl.split(/[?#]/, 1)[0].split("/").pop() || sourceUrl,
      contentType
    });
    return buildDocumentToolResponse({
      sourceLabel: sourceUrl, sourceName: sourceUrl, contentType, normalized, args,
      extra: { url: sourceUrl, ok: response.ok, status: response.status }
    });
  }

  // ---- attachments for vision brains ----

  function isImageMimeType(value = "") {
    return /^image\//i.test(String(value || "").trim());
  }

  async function buildVisionImagesFromAttachments(attachments = []) {
    const imageAttachments = Array.isArray(attachments) ? attachments.filter((attachment) => isImageMimeType(attachment?.type || "")) : [];
    const images = [];
    for (const attachment of imageAttachments.slice(0, 6)) {
      try {
        const file = await readContainerFileBuffer(String(attachment.containerPath || "").trim());
        const contentBase64 = String(file?.contentBase64 || "").trim();
        if (contentBase64) images.push(contentBase64);
      } catch {
        // Ignore unreadable image attachments.
      }
    }
    return images;
  }

  // ---- generated observer artifacts ----

  function normalizeDocumentPathForRules(filePath = "") {
    return String(filePath || "").replace(/\//g, "\\").toLowerCase();
  }

  function isObserverOutputDocumentPath(filePath = "") {
    const lower = normalizeDocumentPathForRules(filePath);
    if (lower.includes("\\observer-output\\")) return true;
    return Boolean(outputRootPrefix) && lower.replace(/\\/g, "/").startsWith(outputRootPrefix);
  }

  function isGeneratedObserverArtifactPath(filePath = "") {
    const lower = normalizeDocumentPathForRules(filePath);
    if (/[/\\]project-backups[/\\]/i.test(lower)) return true;
    const basename = pathModule.basename(lower);
    return isObserverOutputDocumentPath(lower) && (
      /^task-\d+.*\.(txt|md|json)$/i.test(basename)
      || /(?:^|[-_])(summary|status|briefing|heartbeat|cleanup|maintenance|progress|report)(?:[-_]|\.|$)/i.test(basename)
      || basename === "today.md"
    );
  }

  const isVisibleDocument = (entry) => !isGeneratedObserverArtifactPath(entry?.path || entry?.relativePath || "");

  // ---- document index ----

  function emptySnapshot(error = "") {
    return { totalDocuments: 0, newDocuments: [], changedDocuments: [], removedDocuments: [], urgentDocuments: [], topDocuments: [], error };
  }

  // Scans the roots into the summary-level index (no embedding; see ensureInitialDocumentIntelligence).
  async function buildDocumentIndexSnapshot() {
    const index = await retrievalCapability("document:index");
    if (!index) return emptySnapshot(RETRIEVAL_UNAVAILABLE);
    const result = await index({ ingest: false });
    return {
      lastScanAt: Number(result.lastScanAt || 0),
      totalDocuments: Number(result.totalDocuments || 0),
      newDocuments: Array.isArray(result.newEntries) ? result.newEntries : [],
      changedDocuments: Array.isArray(result.changedEntries) ? result.changedEntries : [],
      removedDocuments: Array.isArray(result.removedEntries) ? result.removedEntries : [],
      urgentDocuments: (Array.isArray(result.urgentDocuments) ? result.urgentDocuments : []).filter(isVisibleDocument),
      topDocuments: Array.isArray(result.topDocuments) ? result.topDocuments : []
    };
  }

  async function writeDailyDocumentBriefing(snapshot) {
    const now = Date.now();
    const dayKey = formatDayKey(now);
    await ensurePromptWorkspaceScaffolding(now);
    const visibleUrgentDocuments = Array.isArray(snapshot?.urgentDocuments) ? snapshot.urgentDocuments.filter(isVisibleDocument) : [];
    const lines = [
      "# Daily Briefing",
      "",
      `Generated: ${new Date(now).toLocaleString("en-AU")}`,
      "Focus: assistant documents and attachments. Exports are tracked for reporting, not treated as active work.",
      `Documents tracked: ${Number(snapshot?.totalDocuments || 0)}`,
      `New: ${Array.isArray(snapshot?.newDocuments) ? snapshot.newDocuments.length : 0}`,
      `Changed: ${Array.isArray(snapshot?.changedDocuments) ? snapshot.changedDocuments.length : 0}`,
      `Urgent: ${visibleUrgentDocuments.length}`,
      ""
    ];
    const addSection = (title, entries, formatter) => {
      lines.push(`## ${title}`);
      if (!entries.length) lines.push("- None");
      for (const entry of entries) lines.push(`- ${formatter(entry)}`);
      lines.push("");
    };
    addSection("Needs Attention", visibleUrgentDocuments.slice(0, 8), (entry) => {
      const parts = [entry.relativePath];
      if (entry.actionCandidates?.length) parts.push(`actions: ${entry.actionCandidates.slice(0, 2).join("; ")}`);
      if (entry.dueDates?.length) parts.push(`dates: ${entry.dueDates.slice(0, 2).map((value) => String(value).slice(0, 10)).join(", ")}`);
      if (entry.watchHits?.length) parts.push(`watch: ${entry.watchHits.slice(0, 3).join(", ")}`);
      return parts.join(" | ");
    });
    addSection("New Documents", (snapshot?.newDocuments || []).slice(0, 8), (entry) => `${entry.relativePath} | ${entry.summary || entry.heading}`);
    addSection("Changed Documents", (snapshot?.changedDocuments || []).slice(0, 8), (entry) => `${entry.relativePath} | ${entry.summary || entry.heading}`);

    const content = `${lines.join("\n")}\n`;
    await writeVolumeText(pathModule.join(promptMemoryBriefingsRoot, `${dayKey}.md`), content);
    await writeVolumeText(promptTodayBriefingPath, content);
    return content;
  }

  async function buildDocumentOverviewSummary() {
    const overview = await retrievalCapability("document:overview");
    if (!overview) return [RETRIEVAL_UNAVAILABLE];
    return (await overview({ limit: 6 })).lines;
  }

  // ---- search ----

  const SEARCH_PATTERNS = [
    /find documents about\s+(.+)$/i,
    /search documents for\s+(.+)$/i,
    /search the documents for\s+(.+)$/i,
    /what documents mention\s+(.+)$/i,
    /which documents mention\s+(.+)$/i,
    /find files about\s+(.+)$/i,
    /search files for\s+(.+)$/i
  ];

  function isDocumentSearchRequest(message = "") {
    const lower = String(message || "").toLowerCase().trim();
    return /\b(find documents about|search documents for|search the documents for|what documents mention|which documents mention|find files about|search files for)\b/.test(lower);
  }

  function extractDocumentSearchQuery(message = "") {
    const text = String(message || "").trim();
    for (const pattern of SEARCH_PATTERNS) {
      const match = text.match(pattern);
      if (match?.[1]) return match[1].trim().replace(/[?.!]+$/g, "");
    }
    return text.toLowerCase();
  }

  async function buildDocumentSearchSummary(query = "") {
    const search = await retrievalCapability("document:search-summary");
    if (!search) return [RETRIEVAL_UNAVAILABLE];
    return (await search({ query, limit: 5, syncBeforeSearch: true })).lines;
  }

  // The chunk store, in the shape Nova's callers use (memory recall, maintenance routing, status).
  const retrievalDomain = {
    async searchChunks(query = "", filters = {}, { limit = 5, syncBeforeSearch = true } = {}) {
      const search = await retrievalCapability("retrieval:search");
      if (!search) return { ok: false, available: false, query, matches: [], error: RETRIEVAL_UNAVAILABLE };
      const result = await search({ query, filters, limit, syncBeforeSearch: syncBeforeSearch !== false });
      return { available: result.ok === true, ...result };
    },
    async ingestSelectedRoots({ force = false } = {}) {
      const ingest = await retrievalCapability("retrieval:ingest");
      if (!ingest) return { ok: false, error: RETRIEVAL_UNAVAILABLE };
      return ingest({ scanRoots: true, force });
    },
    async clearWorkspaceIndex() {
      const clear = await retrievalCapability("retrieval:clear");
      return clear ? clear() : { ok: false, error: RETRIEVAL_UNAVAILABLE };
    },
    async getStatus() {
      const status = await retrievalCapability("retrieval:status");
      if (!status) return { enabled: false, running: false, status: "unavailable", error: RETRIEVAL_UNAVAILABLE };
      return status();
    }
  };

  async function ensureInitialDocumentIntelligence() {
    const snapshot = await buildDocumentIndexSnapshot();
    if (snapshot.error) {
      console.warn(`[observer] ${snapshot.error}`);
      return false;
    }
    await writeDailyDocumentBriefing(snapshot);
    // Embedding every chunk is slow, so it runs after startup.
    retrievalDomain.ingestSelectedRoots()
      .then((result) => {
        if (result && result.ok === false) console.warn(`[observer] retrieval ingest: ${result.error || "failed"}`);
      })
      .catch((error) => console.error(`[observer] retrieval ingest failed: ${error?.message || error}`));
    return true;
  }

  // At startup, so the retrieval plugin's own routes show Nova's roots and rules straight away.
  async function syncRetrievalConfig() {
    return Boolean(await retrievalCapability("retrieval:config"));
  }

  return {
    syncRetrievalConfig,
    buildDocumentIndexSnapshot,
    buildDocumentOverviewSummary,
    buildDocumentSearchSummary,
    buildVisionImagesFromAttachments,
    ensureInitialDocumentIntelligence,
    extractDocumentSearchQuery,
    isDocumentSearchRequest,
    isGeneratedObserverArtifactPath,
    isImageMimeType,
    isObserverOutputDocumentPath,
    normalizeDocumentContent,
    retrievalDomain,
    toolReadDocument,
    writeDailyDocumentBriefing
  };
}
