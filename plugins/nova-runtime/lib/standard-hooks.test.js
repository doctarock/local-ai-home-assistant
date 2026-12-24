// The catalog memory plugin, which only understands standard Genesis task records, following
// Nova tasks through the payloads nova-runtime now emits: a stuck Nova task leaves a repair
// lesson, and the next related task's worker:prompt:build gets it as a context message.

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createGenesisPluginManager } from "genesis-runtime/plugin-system";
import createMemoryPlugin from "../../_catalog/genesis-plugins/core/memory/memory-plugin.js";
import { toStandardTask } from "./server/standard-task-view.js";

test("catalog memory learns from a Nova task and feeds it back through worker:prompt:build", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nova-standard-hooks-"));
  const manager = createGenesisPluginManager({ fs, path, runtimeRoot: root, profile: {}, getAppConfig: () => ({}) });
  manager.use(createMemoryPlugin);
  try {
    await manager.initialize();
    const stuck = toStandardTask({
      id: "task-1",
      status: "failed",
      message: "Rotate the nginx access logs on the media server",
      resultSummary: "worker repeated the same failing shell_command across tool rounds"
    });
    await manager.runHook("queue:task-processed", { taskId: stuck.id, status: "failed", task: stuck });

    const next = toStandardTask({ id: "task-2", status: "in_progress", message: "Rotate the nginx error logs on the media server" });
    const built = await manager.runHook("worker:prompt:build", {
      lines: [], message: next.request, taskId: next.id, task: next,
      systemPrompt: "", context: "", contextMessages: [], tools: []
    });
    assert.ok(Array.isArray(built.lines), "Nova-era fields survive");
    const notes = built.contextMessages.map((entry) => entry.content).join("\n");
    assert.match(notes, /got stuck/);
    assert.match(notes, /nginx/);
  } finally {
    await manager.shutdown?.().catch?.(() => {});
    await fs.rm(root, { recursive: true, force: true });
  }
});
