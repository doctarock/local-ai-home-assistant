import test from "node:test";
import assert from "node:assert/strict";
import { createNovaCron } from "./nova-cron.js";

function harness({ capabilities = {} } = {}) {
  const store = {};
  let clock = 1_000_000;
  const created = [];
  const tasks = new Map();
  const api = {
    data: {
      readJson: async (key, fallback) => (key in store ? structuredClone(store[key]) : fallback),
      writeJson: async (key, value) => { store[key] = structuredClone(value); }
    },
    getCapability: (name) => capabilities[name] || null
  };
  const cron = createNovaCron({
    api,
    now: () => clock,
    createTask: async (input) => {
      const task = { id: `task-${created.length + 1}`, status: "queued", ...input };
      created.push(task);
      tasks.set(task.id, task);
      return task;
    },
    getTask: async (id) => tasks.get(id) || null
  });
  return { cron, created, tasks, store, advance: (ms) => { clock += ms; } };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 10));

test("upsert validates, keeps schedule state, and list/remove work", async () => {
  const { cron } = harness();
  await assert.rejects(cron.upsert({ id: "x" }), /directive or targetCapability/);
  const job = await cron.upsert({ id: "daily", directive: "Summarise the day", intervalMs: 1000 });
  assert.equal(job.intervalMs, 60000);
  assert.equal((await cron.list()).length, 1);
  assert.deepEqual(await cron.definitions(), [{ id: "daily", name: "daily", message: "Summarise the day", everyMs: 60000 }]);
  assert.equal(await cron.remove({ id: "daily" }), true);
  assert.equal(await cron.remove({ id: "daily" }), false);
  assert.deepEqual(await cron.list(), []);
});

test("a due directive job queues one Nova task and waits for it before queueing again", async () => {
  const { cron, created, tasks, advance } = harness();
  await cron.upsert({ id: "report", directive: "Write the weekly report", intervalMs: 60000, brainId: "writer" });
  assert.deepEqual(await cron.tick(), ["report"]);
  assert.equal(created.length, 1);
  assert.equal(created[0].message, "Write the weekly report");
  assert.equal(created[0].requestedBrainId, "writer");
  assert.deepEqual(created[0].taskMeta, { source: "cron", cronJobId: "report" });

  assert.deepEqual(await cron.tick(), [], "not due yet");
  advance(60000);
  assert.deepEqual(await cron.tick(), [], "previous run still queued");
  tasks.get("task-1").status = "completed";
  advance(60000);
  assert.deepEqual(await cron.tick(), ["report"]);
  assert.equal(created.length, 2);
});

test("capability jobs call the target directly, honour dueCapability, and record errors", async () => {
  const calls = [];
  let due = false;
  const { cron, created, advance } = harness({
    capabilities: {
      "ops.due": async () => due,
      "ops.run": async (args) => { calls.push(args); },
      "ops.broken": async () => { throw new Error("device busy"); }
    }
  });
  await cron.upsert({ id: "ops", targetCapability: "ops.run", capabilityArgs: { routineId: "r1" }, dueCapability: "ops.due" });
  await cron.upsert({ id: "broken", targetCapability: "ops.broken" });
  assert.deepEqual(await cron.tick(), ["broken"], "ops is not due");
  await flush();
  assert.equal((await cron.list()).find((job) => job.id === "broken").lastError, "device busy");
  due = true;
  advance(60000);
  assert.deepEqual((await cron.tick()).sort(), ["broken", "ops"]);
  await flush();
  assert.deepEqual(calls, [{ routineId: "r1" }]);
  assert.equal(created.length, 0, "capability jobs do not create queue tasks");
});
