export function createRegressionOrchestrator({
  buildRegressionSuiteDefinitions,
  seedRegressionFixtures = async () => [],
  removeSeededRegressionFixtures = async () => {},
  listPluginRegressionSuites = () => [],
  isPluginEnabled = () => true,
  outputRoot,
  containerOutputRoot = "",
  readLatestReport,
  writeLatestReport,
  getActiveLocalWorkerTasks,
  runIntakeRegressionCase,
  runPlannerRegressionCase,
  runWorkerRegressionCase,
  runInternalRegressionCase,
  buildRegressionFailure
} = {}) {
  let latestRegressionRunReport = null;
  let activeRegressionRun = null;

  function getRegressionSuiteDefinitions() {
    const resolvedCoreSuites = buildRegressionSuiteDefinitions({ outputRoot, containerOutputRoot });
    const resolvedPluginSuites = listPluginRegressionSuites({ outputRoot });
    const coreSuites = Array.isArray(resolvedCoreSuites) ? resolvedCoreSuites : [];
    const pluginSuites = Array.isArray(resolvedPluginSuites) ? resolvedPluginSuites : [];
    return [...coreSuites, ...pluginSuites];
  }

  function listRegressionSuites() {
    return getRegressionSuiteDefinitions().map((suite) => ({
      id: suite.id,
      label: suite.label,
      description: suite.description,
      caseCount: Array.isArray(suite.cases) ? suite.cases.length : 0,
      requiresIdleWorkerLane: suite.requiresIdleWorkerLane === true,
      cases: (Array.isArray(suite.cases) ? suite.cases : []).map((entry) => ({
        id: entry.id,
        label: entry.label,
        prompt: entry.prompt
      }))
    }));
  }

  function getLatestRegressionRunReport() {
    return latestRegressionRunReport;
  }

  function getActiveRegressionRun() {
    return activeRegressionRun;
  }

  async function saveLatestRegressionRunReport(report) {
    latestRegressionRunReport = report && typeof report === "object"
      ? JSON.parse(JSON.stringify(report))
      : null;
    await writeLatestReport(latestRegressionRunReport);
  }

  async function loadLatestRegressionRunReport() {
    try {
      latestRegressionRunReport = await readLatestReport();
    } catch {
      latestRegressionRunReport = null;
    }
    return latestRegressionRunReport;
  }

  async function runRegressionSuiteById(suiteId = "") {
    const suites = getRegressionSuiteDefinitions();
    const suite = suites.find((entry) => entry.id === String(suiteId || "").trim());
    if (!suite) {
      throw new Error(`Unknown regression suite: ${suiteId}`);
    }
    if (suite.requiresIdleWorkerLane) {
      const activeLocalWorkerTasks = await getActiveLocalWorkerTasks();
      if (activeLocalWorkerTasks.length) {
        const refs = activeLocalWorkerTasks.slice(0, 3).map((task) => task.codename || task.id).join(", ");
        return {
          suiteId: suite.id,
          label: suite.label,
          description: suite.description,
          startedAt: Date.now(),
          completedAt: Date.now(),
          durationMs: 0,
          passed: false,
          blocked: true,
          summary: `Blocked because the local worker lane is not idle: ${refs}${activeLocalWorkerTasks.length > 3 ? ", and more" : ""}.`,
          results: []
        };
      }
    }
    const startedAt = Date.now();
    const results = [];
    for (const testCase of suite.cases) {
      const caseStartedAt = Date.now();
      // Cases that exercise a plugin's behaviour can't pass while that plugin is disabled; report them as skipped.
      const requiredPlugin = String(testCase.requiresPlugin || "").trim();
      if (requiredPlugin && !isPluginEnabled(requiredPlugin)) {
        results.push({
          id: testCase.id,
          label: testCase.label,
          kind: testCase.kind,
          prompt: testCase.prompt,
          startedAt: caseStartedAt,
          completedAt: caseStartedAt,
          durationMs: 0,
          passed: true,
          skipped: true,
          skipReason: `requires the ${requiredPlugin} plugin, which is disabled`
        });
        continue;
      }
      let outcome;
      try {
        if (testCase.kind === "intake") {
          outcome = await runIntakeRegressionCase(testCase);
        } else if (testCase.kind === "planner") {
          outcome = await runPlannerRegressionCase(testCase);
        } else if (testCase.kind === "worker") {
          outcome = await runWorkerRegressionCase(testCase);
        } else if (testCase.kind === "internal") {
          outcome = await runInternalRegressionCase(testCase);
        } else {
          outcome = buildRegressionFailure(`Unsupported regression case kind: ${testCase.kind}`);
        }
      } catch (error) {
        outcome = buildRegressionFailure(error.message || "Regression case crashed.");
      }
      results.push({
        id: testCase.id,
        label: testCase.label,
        kind: testCase.kind,
        prompt: testCase.prompt,
        startedAt: caseStartedAt,
        completedAt: Date.now(),
        durationMs: Math.max(0, Date.now() - caseStartedAt),
        ...outcome
      });
    }
    const skippedCount = results.filter((entry) => entry.skipped).length;
    const passedCount = results.filter((entry) => entry.passed && !entry.skipped).length;
    const failedCount = results.length - passedCount - skippedCount;
    const skippedNote = skippedCount ? ` (${skippedCount} skipped: required plugin disabled)` : "";
    return {
      suiteId: suite.id,
      label: suite.label,
      description: suite.description,
      startedAt,
      completedAt: Date.now(),
      durationMs: Math.max(0, Date.now() - startedAt),
      passed: failedCount === 0,
      blocked: false,
      passedCount,
      failedCount,
      skippedCount,
      summary: (failedCount === 0
        ? `All ${passedCount} ${suite.label} regression case${passedCount === 1 ? "" : "s"} passed.`
        : `${failedCount} of ${results.length - skippedCount} ${suite.label} regression case${results.length - skippedCount === 1 ? "" : "s"} failed.`) + skippedNote,
      results
    };
  }

  async function runRegressionSuites(requestedSuiteId = "all") {
    if (activeRegressionRun) {
      throw new Error("A regression run is already in progress.");
    }
    const suiteIds = requestedSuiteId === "all"
      ? getRegressionSuiteDefinitions().map((suite) => suite.id)
      : [String(requestedSuiteId || "").trim()];
    activeRegressionRun = {
      suiteId: requestedSuiteId,
      startedAt: Date.now()
    };
    // The planner and worker cases read fixture files from the output folder; the ones seeded for
    // this run are removed afterwards so they don't linger in the user's documents.
    const seeded = await Promise.resolve(seedRegressionFixtures({ outputRoot })).catch(() => []);
    try {
      const suites = [];
      for (const suiteId of suiteIds) {
        suites.push(await runRegressionSuiteById(suiteId));
      }
      const completedAt = Date.now();
      const failedSuites = suites.filter((suite) => suite.passed !== true).length;
      const report = {
        suiteId: requestedSuiteId,
        startedAt: activeRegressionRun.startedAt,
        completedAt,
        durationMs: Math.max(0, completedAt - Number(activeRegressionRun.startedAt || completedAt)),
        passed: failedSuites === 0,
        failedSuites,
        suites
      };
      await saveLatestRegressionRunReport(report);
      return report;
    } finally {
      activeRegressionRun = null;
      await Promise.resolve(removeSeededRegressionFixtures(Array.isArray(seeded) ? seeded : [])).catch(() => {});
    }
  }

  return {
    getActiveRegressionRun,
    getLatestRegressionRunReport,
    listRegressionSuites,
    loadLatestRegressionRunReport,
    runRegressionSuites
  };
}
