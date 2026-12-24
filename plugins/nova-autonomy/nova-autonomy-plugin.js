// Nova Autonomy: the work Nova does on its own. Periodic opportunity scans of the workspace and
// documents, helper-brain scouts, question maintenance (asking the user to fill gaps in USER.md /
// MEMORY.md / PERSONAL.md), idle "recreation" time, and the mail-watch job.
//
// The jobs run as internal tasks in nova-runtime's queue. This plugin takes the services they
// need from nova-runtime ("nova:autonomy:host") and attaches the jobs ("nova:autonomy:attach");
// nova-runtime's queue runs them by job type and its timers call the schedulers. Without this
// plugin Nova still takes and runs tasks, it just does nothing on its own.

import { createNovaAutonomy } from "./lib/autonomy-core.js";

const MANIFEST = {
  schemaVersion: 1,
  // After nova-runtime (5), which provides the host services.
  startupPriority: 6,
  permissions: {
    routes: false,
    uiPanels: false,
    data: false,
    capabilities: [],
    hooks: [],
    runtimeContext: [],
    tools: []
  },
  compatibility: { coreApiMin: "1.7.0", coreApiMax: "" },
  dependencies: {
    requiredCapabilities: ["nova:autonomy:host", "nova:autonomy:attach"],
    optionalCapabilities: []
  },
  security: { isolation: "inprocess" }
};

export default function createNovaAutonomyPlugin() {
  return {
    id: "nova-autonomy",
    name: "Nova Autonomy",
    version: "0.1.0",
    description: "Nova's own initiative: opportunity scans, helper scouts, question maintenance, recreation and mail watch, run through nova-runtime's queue.",
    manifest: MANIFEST,

    async init(api) {
      const host = await api.getCapability("nova:autonomy:host")();
      const jobs = createNovaAutonomy(host);
      await api.getCapability("nova:autonomy:attach")(jobs);
    }
  };
}
