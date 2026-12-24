// The agent-runtime cron contract (cron:upsert | cron:remove | cron:list | cron:tick) on Nova.
//
// Nova's own scheduled jobs are periodic queue tasks that re-queue themselves. Plugins written
// for Genesis (operations, ...) register jobs through cron:upsert instead; those are kept here
// and checked every minute. A due job with a directive becomes an ordinary Nova queued task;
// a job with a targetCapability calls that capability directly (Nova's queue has no
// capability tasks). A job with a dueCapability runs only when that capability returns true.

const ACTIVE_NOVA_STATUSES = new Set(["queued", "in_progress", "waiting_for_user"]);
const MIN_INTERVAL_MS = 60000;

function plainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function createNovaCron({ api, createTask, getTask, now = () => Date.now() } = {}) {
  const STORE_KEY = "cron-jobs";
  const running = new Set();

  async function load() {
    const state = await api.data.readJson(STORE_KEY, { jobs: [] });
    return { jobs: Array.isArray(state?.jobs) ? state.jobs : [] };
  }

  let mutation = Promise.resolve();
  function update(updater) {
    const pending = mutation.then(async () => {
      const state = await load();
      const { changed, value } = await updater(state);
      if (changed) await api.data.writeJson(STORE_KEY, state);
      return value;
    });
    mutation = pending.catch(() => {});
    return pending;
  }

  function capability(name) {
    const handler = api.getCapability(name);
    if (typeof handler !== "function") throw new Error(`capability ${name} is not available`);
    return handler;
  }

  async function upsert(input = {}) {
    const id = String(input.id || "").trim();
    const targetCapability = String(input.targetCapability || "").trim();
    const directive = String(input.directive || "").trim();
    if (!id || (!targetCapability && !directive)) throw new Error("cron job needs id and directive or targetCapability");
    return update(async (state) => {
      const existing = state.jobs.find((job) => job.id === id);
      const job = {
        ...existing,
        id,
        directive: directive || existing?.directive || `Run ${targetCapability}`,
        targetCapability,
        capabilityArgs: plainObject(input.capabilityArgs),
        dueCapability: String(input.dueCapability || "").trim(),
        dueArgs: plainObject(input.dueArgs),
        intervalMs: Math.max(MIN_INTERVAL_MS, Number(input.intervalMs || MIN_INTERVAL_MS)),
        brainId: String(input.brainId || "").trim(),
        lastRunAt: Number(existing?.lastRunAt || 0),
        nextRunAt: Number(existing?.nextRunAt || now()),
        pendingTaskId: String(existing?.pendingTaskId || "")
      };
      state.jobs = [...state.jobs.filter((entry) => entry.id !== id), job];
      return { changed: true, value: job };
    });
  }

  async function remove({ id = "" } = {}) {
    const normalized = String(id || "").trim();
    return update(async (state) => {
      const before = state.jobs.length;
      state.jobs = state.jobs.filter((job) => job.id !== normalized);
      return { changed: before !== state.jobs.length, value: before !== state.jobs.length };
    });
  }

  async function list() {
    return (await load()).jobs;
  }

  // Capability jobs run outside the store lock so a slow one does not hold up the next tick.
  function runCapabilityJob(job) {
    running.add(job.id);
    Promise.resolve()
      .then(() => capability(job.targetCapability)(job.capabilityArgs || {}))
      .then(() => ({ lastError: "" }), (error) => ({ lastError: String(error?.message || error).slice(0, 300) }))
      .then((outcome) => update(async (state) => {
        const stored = state.jobs.find((entry) => entry.id === job.id);
        if (!stored) return { changed: false };
        Object.assign(stored, outcome, { lastCompletedAt: now() });
        return { changed: true };
      }))
      .finally(() => running.delete(job.id));
  }

  async function tick() {
    return update(async (state) => {
      const at = now();
      let changed = false;
      const started = [];
      for (const job of state.jobs) {
        if (Number(job.nextRunAt || 0) > at || running.has(job.id)) continue;
        changed = true;
        job.lastRunAt = at;
        job.nextRunAt = at + Math.max(MIN_INTERVAL_MS, Number(job.intervalMs || MIN_INTERVAL_MS));
        if (job.pendingTaskId) {
          const pending = await getTask(job.pendingTaskId).catch(() => null);
          if (pending && ACTIVE_NOVA_STATUSES.has(String(pending.status || ""))) continue;
          job.pendingTaskId = "";
        }
        try {
          if (job.dueCapability && (await capability(job.dueCapability)(job.dueArgs || {})) !== true) continue;
          if (job.targetCapability) {
            runCapabilityJob(job);
            started.push(job.id);
            continue;
          }
          const task = await createTask({
            message: job.directive,
            ...(job.brainId ? { requestedBrainId: job.brainId } : {}),
            notes: `Queued by scheduled job ${job.id}.`,
            taskMeta: { source: "cron", cronJobId: job.id }
          });
          job.pendingTaskId = String(task?.id || "");
          job.lastError = "";
          started.push(job.id);
        } catch (error) {
          job.lastError = String(error?.message || error).slice(0, 300);
        }
      }
      return { changed, value: started };
    });
  }

  // Lists the jobs on Nova's Scheduler tab (cron:definitions:list).
  async function definitions() {
    return (await list()).map((job) => ({
      id: job.id,
      name: job.id,
      message: job.directive,
      everyMs: Number(job.intervalMs || 0)
    }));
  }

  return { upsert, remove, list, tick, definitions };
}
