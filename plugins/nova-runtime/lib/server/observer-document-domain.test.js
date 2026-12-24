import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { createGenesisPluginManager } from "genesis-runtime/plugin-system";
import { createInitialDocumentRulesState } from "./observer-core-state.js";
import { createObserverDocumentDomain } from "./observer-document-domain.js";

// Qdrant is not needed here: chunk search reports "unavailable" and the summaries fall back to
// the summary-level index, which is what Nova's chat and briefing paths use.
async function withDocuments(run, { retrieval = true } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nova-docs-"));
  const outputRoot = path.join(root, "observer-output");
  const attachmentsRoot = path.join(root, "observer-attachments");
  await fs.mkdir(outputRoot, { recursive: true });
  await fs.mkdir(attachmentsRoot, { recursive: true });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("qdrant offline"); };
  const manager = createGenesisPluginManager({ fs, path, runtimeRoot: path.join(root, "runtime"), profile: {}, getAppConfig: () => ({}) });
  if (retrieval) {
    const { default: createRetrievalPlugin } = await import(`../../../_catalog/genesis-plugins/core/retrieval/retrieval-plugin.js?case=${Math.random()}`);
    manager.use(createRetrievalPlugin);
  }
  const written = new Map();
  let rules = createInitialDocumentRulesState();
  const containerFiles = new Map();
  const domain = createObserverDocumentDomain({
    getCapability: (name) => manager.getCapability(name),
    getDocumentRulesState: () => rules,
    getRetrievalConfig: () => ({ qdrantUrl: "http://127.0.0.1:6333", collectionName: "observer_chunks", apiKeyHandle: "" }),
    observerAttachmentsRoot: attachmentsRoot,
    observerOutputRoot: outputRoot,
    pathModule: path,
    promptMemoryBriefingsRoot: path.join(root, "briefings"),
    promptTodayBriefingPath: path.join(root, "TODAY.md"),
    readContainerFileBuffer: async (target) => {
      const buffer = containerFiles.get(target);
      if (!buffer) throw new Error(`no such file: ${target}`);
      return { contentBase64: buffer.toString("base64"), size: buffer.length };
    },
    resolveToolPath: (value) => (value.startsWith("/") ? value : `/workspace/${value}`),
    workspaceRoot: root,
    writeVolumeText: async (target, content) => { written.set(target, content); }
  });
  try {
    await manager.initialize();
    await run({
      domain, manager, outputRoot, attachmentsRoot, written, containerFiles, root,
      setRules: (next) => { rules = { ...rules, ...next }; }
    });
  } finally {
    globalThis.fetch = realFetch;
    await fs.rm(root, { recursive: true, force: true });
  }
}

test("Nova's roots and document rules reach the retrieval plugin", async () => {
  await withDocuments(async ({ domain, manager, outputRoot, attachmentsRoot, setRules }) => {
    await domain.buildDocumentIndexSnapshot();
    const config = await manager.getCapability("retrieval:config")();
    assert.deepEqual(config.roots.map((entry) => [entry.id, entry.rootPath]), [["output", outputRoot], ["attachments", attachmentsRoot]]);
    assert.ok(config.rules.watchTerms.includes("invoice"));
    assert.ok(config.rules.preferredPathTerms.includes("/observer-attachments/"));
    const outputPrefix = `${outputRoot.replace(/\\/g, "/").toLowerCase()}/`;
    assert.deepEqual(config.rules.deprioritizedPathTerms, ["/observer-output/", outputPrefix]);
    assert.equal(config.collectionName, "observer_chunks");

    // A rule change (memory/trust domain saving documentRulesState) is pushed on the next call.
    setRules({ importantPeople: ["Dana Lee"] });
    await domain.buildDocumentOverviewSummary();
    assert.deepEqual((await manager.getCapability("retrieval:config")()).rules.importantPeople, ["Dana Lee"]);
  });
});

test("snapshot, daily briefing, overview and search keep Nova's shapes", async () => {
  await withDocuments(async ({ domain, outputRoot, attachmentsRoot, written, root }) => {
    await fs.writeFile(path.join(attachmentsRoot, "quote.md"), "# Quote from Acme\nPlease reply to accept the quote.\nPayment due 2026-12-01.");
    await fs.writeFile(path.join(outputRoot, "task-12-summary.md"), "Summary: follow up with the client.");

    const snapshot = await domain.buildDocumentIndexSnapshot();
    assert.equal(snapshot.totalDocuments, 2);
    assert.equal(snapshot.newDocuments.length, 2);
    // Generated observer reports are tracked but never "need attention".
    assert.deepEqual(snapshot.urgentDocuments.map((entry) => entry.relativePath), ["quote.md"]);
    assert.deepEqual(snapshot.urgentDocuments[0].watchHits.sort(), ["quote", "reply"]);

    await domain.writeDailyDocumentBriefing(snapshot);
    const today = written.get(path.join(root, "TODAY.md"));
    assert.match(today, /## Needs Attention\n- quote\.md \| actions: .* \| dates: 2026-12-01 \| watch: /);

    const overview = await domain.buildDocumentOverviewSummary();
    assert.match(overview[0], /tracking 2 documents/);

    assert.equal(domain.isDocumentSearchRequest("find documents about the Acme quote"), true);
    const query = domain.extractDocumentSearchQuery("find documents about the Acme quote?");
    const lines = await domain.buildDocumentSearchSummary(query);
    assert.match(lines[0], /summary-level document index/);
    assert.match(lines[1], /quote\.md/);

    const chunks = await domain.retrievalDomain.searchChunks("acme", {}, { limit: 1, syncBeforeSearch: false });
    assert.equal(chunks.ok, false);
    assert.equal(chunks.available, false);
    const status = await domain.retrievalDomain.getStatus();
    assert.equal(status.collectionName, "observer_chunks");
  });
});

test("observer output is recognised by its root, whatever the folder is called (v2: runtime-data/output)", () => {
  const domain = createObserverDocumentDomain({ observerOutputRoot: "C:\\nova\\runtime-data\\output", pathModule: path });
  assert.equal(domain.isObserverOutputDocumentPath("C:/nova/runtime-data/output/report.md"), true);
  assert.equal(domain.isGeneratedObserverArtifactPath("C:\\nova\\runtime-data\\output\\task-12-summary.md"), true);
  assert.equal(domain.isObserverOutputDocumentPath("C:\\nova\\runtime-data\\outputs\\report.md"), false);
  assert.equal(domain.isObserverOutputDocumentPath("C:\\tmp\\observer-output\\x.md"), true);
});

test("read_document extracts PDF text from the sandbox", async () => {
  await withDocuments(async ({ domain, containerFiles }) => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    pdf.addPage().drawText("Renewal notice: pay by 2027-01-15", { x: 50, y: 700, font, size: 12 });
    containerFiles.set("/workspace/notice.pdf", Buffer.from(await pdf.save()));
    const result = await domain.toolReadDocument({ path: "notice.pdf" });
    assert.equal(result.kind, "pdf");
    assert.equal(result.pages, 1);
    assert.match(result.content, /Renewal notice: pay by 2027-01-15/);
    assert.equal(result.path, "/workspace/notice.pdf");
  });
});

test("without the retrieval plugin, document features say so instead of failing", async () => {
  await withDocuments(async ({ domain }) => {
    const snapshot = await domain.buildDocumentIndexSnapshot();
    assert.equal(snapshot.totalDocuments, 0);
    assert.match(snapshot.error, /retrieval plugin is not loaded/);
    assert.match((await domain.buildDocumentSearchSummary("x"))[0], /retrieval plugin is not loaded/);
    assert.equal(await domain.ensureInitialDocumentIntelligence(), false);
    await assert.rejects(domain.toolReadDocument({ path: "a.pdf" }), /no such file|retrieval plugin/);
  }, { retrieval: false });
});
