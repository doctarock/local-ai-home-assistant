// Nova's start-up and recurring work, from startObserverHttpServer() in Nova's
// observer-bootstrap-service.js, without the HTTP server or process signals: the Genesis host
// owns both. Two differences from Nova:
//   - "runtime:startup" and "runtime:tick:5m" are not emitted here; Genesis core emits them for
//     every plugin (pluginManager.startLifecycle()), and emitting them again would run handlers twice.
//   - every timer is kept so stop() can clear it; stop() then waits (up to 30 s) for in-progress
//     tasks to finish, as Nova's graceful shutdown did.

const DRAIN_TIMEOUT_MS = 30_000;
const DRAIN_POLL_MS = 1_000;

export function startNovaLifecycle(context = {}) {
  const timers = [];
  const report = (message, error) => context.broadcast?.(`[nova] ${message}: ${error?.message || error}`);
  const runSafely = (message, task) => {
    Promise.resolve()
      .then(task)
      .catch((error) => report(message, error));
  };
  const later = (delayMs, message, task) => {
    const handle = setTimeout(() => runSafely(message, task), delayMs);
    handle.unref?.();
    timers.push(() => clearTimeout(handle));
  };
  const every = (intervalMs, message, task) => {
    const handle = setInterval(() => runSafely(message, task), intervalMs);
    handle.unref?.();
    timers.push(() => clearInterval(handle));
  };

  context.scheduleTaskDispatch?.(1000);

  later(1500, "warmup error", () => context.warmRuntimeBrains());
  later(2000, "sandbox error", () => context.ensureObserverToolContainer());
  if (typeof context.runDeferredRuntimeInitialization === "function") {
    later(2100, "deferred runtime initialization error", () => context.runDeferredRuntimeInitialization());
  }
  later(2600, "queue storage maintenance error", () => context.runQueueStorageMaintenance());
  later(2800, "internal periodic close error", () => context.closeCompletedInternalPeriodicTasks());
  later(3000, "retention error", () => context.archiveExpiredCompletedTasks());
  later(5000, "question maintenance job error", () => context.ensureQuestionMaintenanceJob());
  later(6000, "recreation job error", () => context.ensureRecreationJob());

  every(context.modelWarmIntervalMs || 4 * 60 * 1000, "warmup error", () => context.warmRuntimeBrains());
  every(5 * 60 * 1000, "internal periodic close error", () => context.closeCompletedInternalPeriodicTasks());
  every(context.taskRetentionSweepMs || 6 * 60 * 60 * 1000, "retention error", () => context.archiveExpiredCompletedTasks());
  every(context.taskRetentionSweepMs || 6 * 60 * 60 * 1000, "queue storage maintenance error", () => context.runQueueStorageMaintenance());
  every(15 * 60 * 1000, "question maintenance job error", () => context.ensureQuestionMaintenanceJob());
  every(15 * 60 * 1000, "recreation job error", () => context.ensureRecreationJob());
  every(15_000, "cron tick error", () => context.tickObserverCronQueue());

  context.broadcast?.("[nova] runtime started");

  let stopped = false;
  async function stop(reason = "shutdown") {
    if (stopped) return;
    stopped = true;
    for (const clear of timers.splice(0)) clear();
    for (const client of [...(context.clients || []), ...(context.observerEventClients || [])]) {
      try { client.end(); } catch {}
    }
    const countInProgress = async () => {
      try {
        const tasks = await context.listAllTasks?.();
        return Array.isArray(tasks?.inProgress) ? tasks.inProgress.length : 0;
      } catch {
        return 0;
      }
    };
    let inProgress = await countInProgress();
    if (inProgress > 0) {
      console.log(`[nova] ${reason}: waiting for ${inProgress} in-progress task(s) (max ${DRAIN_TIMEOUT_MS / 1000}s)`);
      const startedAt = Date.now();
      while (inProgress > 0 && Date.now() - startedAt < DRAIN_TIMEOUT_MS) {
        await new Promise((resolve) => setTimeout(resolve, DRAIN_POLL_MS));
        inProgress = await countInProgress();
      }
      if (inProgress > 0) console.warn(`[nova] ${inProgress} task(s) still in progress at shutdown`);
    }
  }

  return { stop };
}
