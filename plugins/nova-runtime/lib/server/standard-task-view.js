// The standard Genesis task record (vendor/genesis-runtime/docs/hooks.md) for a Nova task.
//
// Catalog plugins that follow agent tasks (memory, cognition, server-ops, airchat-agent ...) read
// `payload.task` on the standard hooks as { id, status, request, source, author, metadata, plan,
// actions, result, error, usage } with status queued | in_progress | waiting | done | failed |
// interrupted. Nova's own record keeps every field, so Nova-era plugins that read codename,
// internalJobType, resultSummary and the like still find them; Nova's status is kept as novaStatus.

const STANDARD_STATUS = {
  queued: "queued",
  in_progress: "in_progress",
  waiting_for_user: "waiting",
  completed: "done",
  closed: "done",
  failed: "failed",
  aborted: "interrupted",
  interrupted: "interrupted"
};

export function standardTaskStatus(status = "") {
  const value = String(status || "").trim();
  return STANDARD_STATUS[value] || value;
}

function plainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function taskSource(task, meta) {
  const explicit = String(task.source || meta.source || "").trim();
  if (explicit) return explicit;
  if (task.scheduler?.periodic) return "cron";
  if (String(task.internalJobType || "").trim()) return "internal";
  return "nova";
}

export function toStandardTask(task) {
  if (!task || typeof task !== "object") {
    return null;
  }
  const status = standardTaskStatus(task.status);
  const meta = plainObject(task.taskMeta);
  const summary = String(task.resultSummary || task.reviewSummary || task.workerSummary || "").trim();
  return {
    ...task,
    id: String(task.id || "").trim(),
    status,
    novaStatus: String(task.status || "").trim(),
    request: String(task.originalMessage || task.message || "").trim(),
    source: taskSource(task, meta),
    author: String(task.author || meta.author || "").trim(),
    metadata: {
      ...meta,
      sessionId: String(task.sessionId || "").trim(),
      ...(task.codename ? { codename: task.codename } : {}),
      ...(task.internalJobType ? { internalJobType: task.internalJobType } : {})
    },
    plan: task.plan ?? null,
    // Filled from the flight recorder's tool steps when the task finishes (toStandardActions).
    actions: Array.isArray(task.actions) ? task.actions : [],
    result: task.result ?? (status === "done" || status === "waiting" ? { text: summary } : null),
    error: String(task.error || (status === "failed" || status === "interrupted" ? summary || task.notes || "" : "")).trim(),
    usage: task.usage ?? null
  };
}

// The standard action list ({ tool, args, result }, failed calls with result "error: ...") from
// the flight recorder's tool steps. Kept small because it is stored on the task record: the
// last MAX_ACTIONS calls, with args and results shortened; the full log stays in the recorder.
const MAX_ACTIONS = 40;
const MAX_ARGS_TEXT = 600;
const MAX_RESULT_TEXT = 400;

function shorten(text = "", max = 0) {
  const value = String(text || "");
  return value.length > max ? `${value.slice(0, max)}...` : value;
}

function actionArgs(preview = "") {
  const text = String(preview || "").trim();
  if (!text) return {};
  if (text.length <= MAX_ARGS_TEXT) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {
      // a preview cut short by the recorder; keep it as text
    }
  }
  return { preview: shorten(text, MAX_ARGS_TEXT) };
}

export function toStandardActions(steps = []) {
  return (Array.isArray(steps) ? steps : [])
    .filter((step) => step && String(step.name || "").trim())
    .slice(-MAX_ACTIONS)
    .map((step) => {
      const ok = step.semanticOk === true;
      return {
        tool: String(step.name).trim(),
        args: actionArgs(step.argsPreview),
        result: ok
          ? shorten(step.resultPreview, MAX_RESULT_TEXT)
          : `error: ${shorten(step.error || step.failureClass || "failed", MAX_RESULT_TEXT)}`,
        ok,
        step: Number(step.step || 0),
        at: Number(step.at || 0)
      };
    });
}
