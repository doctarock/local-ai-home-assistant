import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { standardTaskStatus, toStandardActions, toStandardTask } from "./standard-task-view.js";
import { createTaskFlightRecorderService } from "./task-flight-recorder-service.js";

test("Nova statuses map to the standard Genesis ones", () => {
  assert.equal(standardTaskStatus("queued"), "queued");
  assert.equal(standardTaskStatus("in_progress"), "in_progress");
  assert.equal(standardTaskStatus("waiting_for_user"), "waiting");
  assert.equal(standardTaskStatus("completed"), "done");
  assert.equal(standardTaskStatus("closed"), "done");
  assert.equal(standardTaskStatus("failed"), "failed");
  assert.equal(standardTaskStatus("something-new"), "something-new");
});

test("a completed Nova task becomes a standard record and keeps its Nova fields", () => {
  const task = toStandardTask({
    id: "task-1",
    codename: "Bright Owl",
    status: "completed",
    message: "Queued wrapper text",
    originalMessage: "Check the disk usage",
    sessionId: "Main",
    internalJobType: "",
    resultSummary: "Root filesystem is 81% used.",
    taskMeta: { airchatThread: "t-9" }
  });
  assert.equal(task.id, "task-1");
  assert.equal(task.status, "done");
  assert.equal(task.novaStatus, "completed");
  assert.equal(task.request, "Check the disk usage");
  assert.equal(task.source, "nova");
  assert.deepEqual(task.result, { text: "Root filesystem is 81% used." });
  assert.equal(task.error, "");
  assert.deepEqual(task.actions, []);
  assert.equal(task.metadata.airchatThread, "t-9");
  assert.equal(task.metadata.codename, "Bright Owl");
  assert.equal(task.codename, "Bright Owl");
  assert.equal(task.resultSummary, "Root filesystem is 81% used.");
});

test("failed, scheduled and internal tasks get an error and a source", () => {
  const failed = toStandardTask({ id: "t2", status: "failed", message: "x", resultSummary: "worker made no semantic tool progress" });
  assert.equal(failed.error, "worker made no semantic tool progress");
  assert.equal(failed.result, null);
  assert.equal(toStandardTask({ id: "t3", status: "queued", scheduler: { periodic: true } }).source, "cron");
  assert.equal(toStandardTask({ id: "t4", status: "queued", internalJobType: "mail_watch" }).source, "internal");
  assert.equal(toStandardTask({ id: "t5", status: "queued", taskMeta: { source: "airchat" } }).source, "airchat");
  assert.equal(toStandardTask(null), null);
});

test("the flight recorder's tool steps become the standard action list", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nova-actions-"));
  try {
    const recorder = createTaskFlightRecorderService({ fs, pathModule: path, root });
    await recorder.appendToolStep("task-1", { step: 1, name: "list_files", argsPreview: JSON.stringify({ path: "/home/nova/observer-output" }), transportOk: true, semanticOk: true, resultPreview: "{\"entries\":[\"a.md\"]}" });
    await recorder.appendToolStep("task-1", { step: 2, name: "write_file", argsPreview: JSON.stringify({ path: "b.md", content: "x".repeat(5000) }), transportOk: true, semanticOk: false, error: "token repeat limit reached" });
    const actions = toStandardActions(await recorder.readToolSteps("task-1"));
    assert.equal(actions.length, 2);
    assert.deepEqual(actions[0].args, { path: "/home/nova/observer-output" });
    assert.equal(actions[0].result, "{\"entries\":[\"a.md\"]}");
    assert.equal(actions[0].ok, true);
    assert.equal(actions[1].tool, "write_file");
    assert.match(actions[1].result, /^error: token repeat limit reached/);
    assert.ok(actions[1].args.preview.length <= 603, "long args are shortened");
    assert.deepEqual(await recorder.readToolSteps("no-such-task"), []);
    // On the standard view, a finished task carries them.
    assert.equal(toStandardTask({ id: "task-1", status: "completed", message: "x", actions }).actions.length, 2);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("the action list keeps only the most recent calls", () => {
  const steps = Array.from({ length: 55 }, (_, index) => ({ step: index + 1, name: "read_file", argsPreview: "{}", semanticOk: true, resultPreview: "ok" }));
  const actions = toStandardActions(steps);
  assert.equal(actions.length, 40);
  assert.equal(actions[0].step, 16);
  assert.deepEqual(toStandardActions(null), []);
});
