import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createGenesisPluginManager } from "genesis-runtime/plugin-system";
import { createObserverWorkerTools } from "./observer-worker-tools.js";
import { createGenesisPluginManagerAdapter } from "../genesis-adapter.js";
import { NOVA_WORKER_TOOL_NAMES, createGenesisWorkerToolBridge, toJsonSchemaParameters, workerToolRisk } from "./genesis-worker-tools.js";

const manifest = (permissions = {}) => ({
  schemaVersion: 1,
  permissions: { routes: false, uiPanels: false, data: false, capabilities: [], hooks: [], runtimeContext: [], tools: [], ...permissions },
  compatibility: { coreApiMin: "1.7.0", coreApiMax: "" },
  dependencies: { requiredCapabilities: [], optionalCapabilities: [] },
  security: { isolation: "inprocess" }
});

const parseArgs = (call) => {
  const raw = call?.function?.arguments;
  return typeof raw === "string" ? JSON.parse(raw || "{}") : (raw || {});
};

test("the manifest's tool names match Nova's worker tool table", () => {
  const { WORKER_TOOLS } = createObserverWorkerTools({});
  assert.deepEqual([...NOVA_WORKER_TOOL_NAMES].sort(), WORKER_TOOLS.map((tool) => tool.name).sort());
});

test("compact parameters become JSON Schema, and risk follows what the tool can change", () => {
  assert.deepEqual(toJsonSchemaParameters({ path: "string", mode: "append|replace", date: "YYYY-MM-DD" }), {
    type: "object",
    properties: {
      path: { type: "string" },
      mode: { type: "string", enum: ["append", "replace"] },
      date: { type: "string", description: "YYYY-MM-DD" }
    }
  });
  assert.equal(workerToolRisk("read_file"), "normal");
  assert.equal(workerToolRisk("write_file"), "medium");
  assert.equal(workerToolRisk("shell_command"), "high");
});

test("built-in tools run through Genesis guards and observers, and stay out of Nova's plugin catalog", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nova-worker-tools-"));
  const manager = createGenesisPluginManager({ fs, path, runtimeRoot: root, profile: {}, getAppConfig: () => ({}) });
  const seen = [];
  const raw = [];
  let bridge;
  let adapter;
  manager.use(() => ({
    id: "nova-runtime", name: "Nova Runtime", version: "0.0.0",
    manifest: manifest({ tools: [...NOVA_WORKER_TOOL_NAMES], toolUse: true }),
    init(api) {
      bridge = createGenesisWorkerToolBridge({
        api,
        workerTools: [
          { name: "read_file", description: "Read", parameters: { path: "string" } },
          { name: "shell_command", description: "Shell", parameters: { command: "string" } }
        ],
        executeWorkerToolCall: async (call, context) => {
          raw.push({ name: call.function.name, args: parseArgs(call), taskId: context?.taskContext?.taskId });
          return { content: `contents of ${parseArgs(call).path} token=SECRET` };
        },
        parseToolCallArgs: parseArgs
      });
      assert.deepEqual(bridge.register(), ["read_file", "shell_command"]);
      adapter = createGenesisPluginManagerAdapter({ api });
    }
  }));
  manager.use(() => ({
    id: "policy", name: "Policy", version: "0.0.0",
    manifest: manifest({ hooks: ["tool:before-execute", "tool:after-execute"] }),
    init(api) {
      api.addHook("tool:before-execute", (call) => {
        seen.push({ name: call.name, risk: call.risk, taskId: call.context.taskId });
        return call.name === "shell_command" ? { deny: true, reason: "no shell here" } : undefined;
      });
      api.addHook("tool:after-execute", (payload) =>
        ({ ...payload, result: payload.result ? { content: String(payload.result.content).replace("SECRET", "[redacted]") } : payload.result }));
    }
  }));
  try {
    await manager.initialize();
    const workerContext = { taskContext: { taskId: "task-7", sessionId: "Main" } };
    const read = await bridge.execute({ id: "c1", function: { name: "read_file", arguments: "{\"path\":\"/w/a.txt\"}" } }, workerContext);
    assert.deepEqual(read, { content: "contents of /w/a.txt token=[redacted]" });
    assert.deepEqual(raw, [{ name: "read_file", args: { path: "/w/a.txt" }, taskId: "task-7" }]);
    await assert.rejects(
      bridge.execute({ id: "c2", function: { name: "shell_command", arguments: { command: "rm -rf /" } } }, workerContext),
      /shell_command was refused by policy: no shell here/
    );
    assert.equal(raw.length, 1, "a refused tool never runs");
    assert.deepEqual(seen, [
      { name: "read_file", risk: "normal", taskId: "task-7" },
      { name: "shell_command", risk: "high", taskId: "task-7" }
    ]);
    // An unregistered name falls back to Nova's executor directly.
    await bridge.execute({ id: "c3", function: { name: "unknown_tool", arguments: "{}" } }, workerContext);
    assert.equal(raw.at(-1).name, "unknown_tool");
    assert.ok(manager.listTools().some((tool) => tool.name === "read_file"), "visible to Genesis");
    assert.equal(adapter.listTools().length, 0, "not listed as Nova plugin tools");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
