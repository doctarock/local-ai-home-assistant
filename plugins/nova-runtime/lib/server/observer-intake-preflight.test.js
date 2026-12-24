import test from "node:test";
import assert from "node:assert/strict";
import { createObserverIntakePreflight } from "./observer-intake-preflight.js";
import { isOutputStatusRequest } from "./observer-request-heuristics.js";

function preflightWith({ native = { type: "output_status", text: "listing" } } = {}) {
  const nativeCalls = [];
  const plannerCalls = [];
  const preflight = createObserverIntakePreflight({
    getSessionHistory: () => [],
    listIdleHelperBrains: async () => [],
    looksLikeFollowUpMessage: () => false,
    normalizeUserRequest: (value = "") => String(value).trim(),
    planIntakeWithBrain: async (args) => {
      plannerCalls.push(args);
      return { action: "enqueue", replyText: "", tasks: [{ message: args.message }] };
    },
    tryBuildObserverNativeResponse: async (message, options = {}) => {
      nativeCalls.push({ message, options });
      return options.conversationOnly ? null : native;
    }
  });
  return { preflight, nativeCalls, plannerCalls };
}

test("a native answer resolves an ordinary request", async () => {
  const { preflight, plannerCalls } = preflightWith();
  const result = await preflight.runIntakeWithOptionalRewrite({ message: "what's in the output folder" });
  assert.equal(result.nativeResponse?.type, "output_status");
  assert.equal(plannerCalls.length, 0);
});

test("forceToolUse skips native answers and goes to the intake planner", async () => {
  const { preflight, nativeCalls, plannerCalls } = preflightWith();
  const result = await preflight.runIntakeWithOptionalRewrite({ message: "what's in the output folder", forceToolUse: true });
  assert.equal(result.nativeResponse, null);
  assert.equal(nativeCalls.length, 0);
  assert.equal(plannerCalls.length, 1);
  assert.equal(plannerCalls[0].forceToolUse, true);
  assert.equal(result.intakePlan.action, "enqueue");
});

test("mentioning the output folder in a work request is not an output listing request", () => {
  for (const message of [
    "what's in the output folder",
    "show me the output folder",
    "list the output directory",
    "anything new in observer-output?",
    "what did you generate"
  ]) {
    assert.equal(isOutputStatusRequest(message), true, message);
  }
  for (const message of [
    "Write a summary of the meeting notes to the output folder",
    "save the report in the output directory",
    "copy invoice.pdf into the output folder",
    "create a checklist file in observer-output"
  ]) {
    assert.equal(isOutputStatusRequest(message), false, message);
  }
});
