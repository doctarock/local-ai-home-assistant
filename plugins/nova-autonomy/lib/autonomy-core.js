// Builds Nova's periodic jobs from the services nova-runtime hands over ("nova:autonomy:host").
// Each module takes one options object; later modules also get the earlier ones' functions
// (the scan uses the maintenance helpers, maintenance uses the opportunity references).
import { createObserverOpportunityDomain } from "./observer-opportunity-domain.js";
import { createObserverMaintenanceSupport } from "./observer-maintenance-support.js";
import { createObserverOpportunityScan } from "./observer-opportunity-scan.js";
import { createObserverPeriodicJobs } from "./observer-periodic-jobs.js";
import { createObserverRecreationJob } from "./observer-recreation-job.js";

export function createNovaAutonomy(host = {}) {
  const opportunity = createObserverOpportunityDomain(host);
  const maintenance = createObserverMaintenanceSupport({ ...host, ...opportunity });
  const scan = createObserverOpportunityScan({ ...host, ...opportunity, ...maintenance });
  const periodic = createObserverPeriodicJobs(host);
  const recreation = createObserverRecreationJob(host);

  // What nova-runtime runs: internal jobs by type (from the queue) and the schedulers.
  return {
    executeOpportunityScanJob: scan.executeOpportunityScanJob,
    executeHelperScoutJob: maintenance.executeHelperScoutJob,
    executeQuestionMaintenanceJob: maintenance.executeQuestionMaintenanceJob,
    executeRecreationJob: recreation.executeRecreationJob,
    executeMailWatchJob: periodic.executeMailWatchJob,
    ensureOpportunityScanJob: scan.ensureOpportunityScanJob,
    ensureQuestionMaintenanceJob: periodic.ensureQuestionMaintenanceJob,
    ensureRecreationJob: recreation.ensureRecreationJob,
    runMailWatchRulesNow: periodic.runMailWatchRulesNow,
    findActiveProjectCycleTask: maintenance.findActiveProjectCycleTask
  };
}
