// Text file operations inside the sandbox container, as Node scripts run through the sandbox
// plugin's "sandbox:exec-node" (from Nova's sandbox-workspace-service.js, same behaviour):
//   writeTextFile(target, content, { append })  -> { path, bytes, append }
//   editTextFile(target, { edits | oldText/newText, replaceAll, expectedReplacements })
//     -> { path, bytes, replacements, editCount, edits }; an edit whose newText is already in
//        place counts as alreadyApplied instead of failing
//   movePath(from, to, { overwrite })           -> { from, to, overwrite }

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
`;

const WRITE_SCRIPT = `
const fs = require("fs/promises");
const path = require("path");
${READ_STDIN}
async function main() {
  const payload = await readPayload();
  await fs.mkdir(path.posix.dirname(payload.target), { recursive: true });
  if (payload.append) {
    await fs.appendFile(payload.target, payload.content, "utf8");
  } else {
    await fs.writeFile(payload.target, payload.content, "utf8");
  }
  process.stdout.write(JSON.stringify({ path: payload.target, bytes: Buffer.byteLength(payload.content, "utf8"), append: Boolean(payload.append) }));
}
main().catch(fail);
`;

const EDIT_SCRIPT = `
const fs = require("fs/promises");
const path = require("path");
${READ_STDIN}
function normalizeEdits(payload) {
  if (Array.isArray(payload.edits) && payload.edits.length) return payload.edits;
  return [{ oldText: payload.oldText, newText: payload.newText, replaceAll: payload.replaceAll, expectedReplacements: payload.expectedReplacements }];
}
function countOccurrences(content, needle) {
  if (!needle) return 0;
  let count = 0;
  let index = 0;
  while ((index = content.indexOf(needle, index)) !== -1) {
    count += 1;
    index += needle.length || 1;
  }
  return count;
}
async function main() {
  const payload = await readPayload();
  const normalizedEdits = normalizeEdits(payload).map((entry) => ({
    oldText: String(entry && Object.prototype.hasOwnProperty.call(entry, "oldText") ? entry.oldText : ""),
    newText: String(entry && Object.prototype.hasOwnProperty.call(entry, "newText") ? entry.newText : ""),
    replaceAll: Boolean(entry && entry.replaceAll),
    expectedReplacements: entry && entry.expectedReplacements != null ? Number(entry.expectedReplacements) : null
  }));
  if (!normalizedEdits.length) throw new Error("at least one edit is required");
  let content = await fs.readFile(payload.target, "utf8");
  let totalReplacements = 0;
  const applied = [];
  for (const entry of normalizedEdits) {
    if (!entry.oldText) throw new Error("edit oldText is required");
    const replacementCount = entry.replaceAll ? countOccurrences(content, entry.oldText) : (content.includes(entry.oldText) ? 1 : 0);
    if (replacementCount < 1) {
      const alreadyAppliedCount = entry.newText
        ? (entry.replaceAll ? countOccurrences(content, entry.newText) : (content.includes(entry.newText) ? 1 : 0))
        : 0;
      const expectedAlreadyApplied = entry.expectedReplacements != null
        ? alreadyAppliedCount === entry.expectedReplacements
        : alreadyAppliedCount > 0;
      if (expectedAlreadyApplied) {
        applied.push({ oldText: entry.oldText, newText: entry.newText, replaceAll: entry.replaceAll, replacements: 0, alreadyApplied: true });
        continue;
      }
      throw new Error("oldText not found in " + payload.target);
    }
    if (entry.expectedReplacements != null && replacementCount !== entry.expectedReplacements) {
      throw new Error("expected " + entry.expectedReplacements + " replacement(s) but found " + replacementCount);
    }
    content = entry.replaceAll ? content.split(entry.oldText).join(entry.newText) : content.replace(entry.oldText, entry.newText);
    totalReplacements += replacementCount;
    applied.push({ oldText: entry.oldText, newText: entry.newText, replaceAll: entry.replaceAll, replacements: replacementCount });
  }
  await fs.mkdir(path.posix.dirname(payload.target), { recursive: true });
  await fs.writeFile(payload.target, content, "utf8");
  process.stdout.write(JSON.stringify({ path: payload.target, bytes: Buffer.byteLength(content, "utf8"), replacements: totalReplacements, editCount: applied.length, edits: applied }));
}
main().catch(fail);
`;

const MOVE_SCRIPT = `
const fs = require("fs/promises");
const path = require("path");
${READ_STDIN}
async function main() {
  const payload = await readPayload();
  await fs.mkdir(path.posix.dirname(payload.to), { recursive: true });
  if (payload.overwrite) await fs.rm(payload.to, { recursive: true, force: true });
  await fs.rename(payload.from, payload.to);
  process.stdout.write(JSON.stringify({ from: payload.from, to: payload.to, overwrite: Boolean(payload.overwrite) }));
}
main().catch(fail);
`;

export function createContainerFileOps({ execNode }) {
  return {
    writeTextFile(target, content, { append = false, timeoutMs = 30000 } = {}) {
      return execNode(WRITE_SCRIPT, { target, content: String(content ?? ""), append: Boolean(append) }, timeoutMs);
    },
    editTextFile(target, { edits = [], oldText = "", newText = "", replaceAll = false, expectedReplacements = null, timeoutMs = 30000 } = {}) {
      return execNode(EDIT_SCRIPT, { target, edits, oldText, newText, replaceAll: Boolean(replaceAll), expectedReplacements }, timeoutMs);
    },
    movePath(from, to, { overwrite = false, timeoutMs = 30000 } = {}) {
      return execNode(MOVE_SCRIPT, { from, to, overwrite: Boolean(overwrite) }, timeoutMs);
    }
  };
}
