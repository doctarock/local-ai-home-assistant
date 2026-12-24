import test from "node:test";
import assert from "node:assert/strict";
import { createIntakePlannerService, inferScheduleFromMessage } from "./intake-planner-service.js";

test("a plan rebuilt from the raw message keeps the user's cadence or delay", () => {
  assert.deepEqual(inferScheduleFromMessage("in 5m inspect the completed queue"), { every: "", delay: "5m" });
  assert.deepEqual(inferScheduleFromMessage("every 2h review failed tasks"), { every: "2h", delay: "" });
  assert.deepEqual(inferScheduleFromMessage("every 15m check, then in 5m"), { every: "15m", delay: "" });
  assert.deepEqual(inferScheduleFromMessage("check in 3 days"), { every: "", delay: "" });
  assert.deepEqual(inferScheduleFromMessage("read the file"), { every: "", delay: "" });
});

function plannerReplying(reply) {
  return createIntakePlannerService({
    buildIntakeSystemPrompt: async () => "system",
    compactHookText: (value = "") => String(value),
    extractJsonObject: (text) => JSON.parse(text),
    getBrain: async () => ({ id: "intake", model: "test-model" }),
    intakeMessageExplicitlyRequestsScheduling: () => false,
    isLightweightPlannerReplyRequest: () => false,
    looksLikeLowSignalPlannerTaskMessage: () => false,
    normalizeAgentSelfReference: (value) => value,
    normalizeIntakeReplyText: ({ replyText }) => replyText,
    normalizeToolCallRecord: (call) => call,
    pluginManagerProvider: () => null,
    runOllamaJsonGenerate: async () => ({ ok: true, text: JSON.stringify(reply) }),
    shapePlannerTaskMessage: (value) => value
  });
}

test("with forceToolUse, a model's reply-only plan is queued for the worker instead", async () => {
  const planner = plannerReplying({ action: "reply_only", final_text: "Listing the files.", final: true });
  const message = "List the files in the output folder every 30m";
  const normal = await planner.planIntakeWithBrain({ message });
  assert.equal(normal.action, "reply_only");
  const forced = await planner.planIntakeWithBrain({ message, forceToolUse: true });
  assert.equal(forced.action, "enqueue");
  assert.deepEqual(forced.tasks, [{ message, every: "30m", delay: "" }]);
});

test("with forceToolUse, a clarifying question still stands", async () => {
  const planner = plannerReplying({ action: "clarify", final_text: "Which folder?", final: true });
  const plan = await planner.planIntakeWithBrain({ message: "tidy that folder", forceToolUse: true });
  assert.equal(plan.action, "clarify");
});
