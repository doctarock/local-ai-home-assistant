import test from "node:test";
import assert from "node:assert/strict";
import { createWorkspaceTransactionService } from "./workspace-transaction-service.js";

// The engine itself is tested in the catalog (workspace-transactions.test.js and, against Docker,
// workspace-plugin.docker.test.js). Here: Nova's paths and the capability calls.
function recorder() {
  const calls = [];
  const getCapability = (name) => async (args) => {
    calls.push({ name, args });
    return { ok: true, name };
  };
  return { calls, getCapability };
}

const resolveToolPath = (value = "") => (String(value).startsWith("/") ? String(value) : `/home/nova/.observer-sandbox/workspace/${value}`);

test("tool paths are resolved to container paths before the workspace plugin sees them", async () => {
  const { calls, getCapability } = recorder();
  const service = createWorkspaceTransactionService({ getCapability, resolveToolPath });
  const context = { taskContext: { taskId: "task-1" }, toolCallId: "c1" };
  await service.transactWriteFile({ path: "notes/a.md", content: "x" }, context);
  await service.transactEditFile({ filePath: "notes/a.md", oldText: "x", newText: "y" }, context);
  await service.transactMovePath({ from: "notes/a.md", to: "/home/nova/out/a.md" }, context);
  assert.deepEqual(calls.map((call) => call.name), ["workspace:txn:write-file", "workspace:txn:edit-file", "workspace:txn:move-path"]);
  assert.equal(calls[0].args.args.path, "/home/nova/.observer-sandbox/workspace/notes/a.md");
  assert.equal(calls[0].args.context, context);
  assert.equal(calls[1].args.args.path, "/home/nova/.observer-sandbox/workspace/notes/a.md");
  assert.equal(calls[1].args.args.oldText, "x");
  assert.equal(calls[2].args.args.fromPath, "/home/nova/.observer-sandbox/workspace/notes/a.md");
  assert.equal(calls[2].args.args.toPath, "/home/nova/out/a.md");
});

test("approval, external transactions, rollback and listing map onto workspace:txn:*", async () => {
  const { calls, getCapability } = recorder();
  const service = createWorkspaceTransactionService({ getCapability, resolveToolPath });
  await service.proposeExternalSideEffectTransaction({ domain: "mail" }, { taskId: "t" });
  await service.completeExternalTransaction("txn-1", { ok: true });
  await service.approveTransaction("txn-2", { actor: "user" });
  await service.rejectTransaction("txn-3", { reason: "no" });
  await service.applyApprovedTransaction("txn-2");
  await service.rollbackTransaction("txn-2", { force: true });
  await service.listTransactionsForTask("t");
  await service.validateReadBasis("/w/a.md", "abc");
  assert.deepEqual(calls.map((call) => call.name), [
    "workspace:txn:propose-side-effect", "workspace:txn:complete-external", "workspace:txn:approve", "workspace:txn:reject",
    "workspace:txn:apply-approved", "workspace:txn:rollback", "workspace:txn:list", "workspace:txn:validate-read-basis"
  ]);
  assert.deepEqual(calls[5].args, { transactionId: "txn-2", options: { force: true } });
  assert.deepEqual(calls[7].args, { path: "/w/a.md", expectedHash: "abc" });
});

test("without the workspace plugin, changes fail clearly and listing is empty", async () => {
  const service = createWorkspaceTransactionService({ getCapability: () => null, resolveToolPath });
  await assert.rejects(service.transactWriteFile({ path: "a.md", content: "x" }), /catalog workspace plugin is not loaded/);
  assert.deepEqual(await service.listTransactionsForTask("t"), []);
});
