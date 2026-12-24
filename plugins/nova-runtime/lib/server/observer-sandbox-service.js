// Nova's sandbox container is the catalog "sandbox" plugin's container. This module pushes
// Nova's layout to sandbox:config:save (before the first call, and whenever it changes) and
// gives the rest of Nova the two primitives it has always used:
//   ensureObserverToolContainer()                 -> sandbox:ensure-container
//   runObserverToolContainerNode(script, payload) -> sandbox:exec-node
// plus `call(name, args)` for the catalog's file operations (lib/server/sandbox-state-store.js,
// lib/server/sandbox-io-service.js).
//
// Nova's layout: image nova-safe, user nova, one state volume holding the workspace
// (<state>/workspace, no separate workspace volume), input/output bound from runtime-data,
// and Nova's workspace folders created by the bootstrap.

import path from "path";

const SANDBOX_UNAVAILABLE = "The sandbox is unavailable: the catalog sandbox plugin is not loaded.";

export function createObserverSandboxService({
  getCapability = () => null,
  observerToolContainer,
  observerToolImage,
  observerToolStateVolume,
  observerInputHostRoot,
  observerOutputHostRoot,
  observerToolRuntimeUser,
  observerContainerStateRoot,
  observerContainerWorkspaceRoot,
  observerContainerInputRoot,
  observerContainerOutputRoot,
  observerContainerSkillsRoot
} = {}) {
  const runtimeUser = String(observerToolRuntimeUser || "").trim() || "nova";

  function normalizeDockerComparePath(value = "") {
    return path.resolve(String(value || "")).replaceAll("\\", "/").toLowerCase();
  }

  function desiredSandboxConfig() {
    return {
      image: observerToolImage,
      containerName: observerToolContainer,
      stateVolume: observerToolStateVolume,
      workspaceVolume: "",
      runtimeUser,
      containerStateRoot: observerContainerStateRoot,
      containerWorkspaceRoot: observerContainerWorkspaceRoot,
      containerInputRoot: observerContainerInputRoot,
      containerOutputRoot: observerContainerOutputRoot,
      inputHostRoot: observerInputHostRoot,
      outputHostRoot: observerOutputHostRoot,
      bootstrapDirs: [
        "projects",
        "memory",
        "memory/questions",
        "memory/personal",
        "memory/briefings",
        ...(observerContainerSkillsRoot ? [observerContainerSkillsRoot] : [])
      ],
      rejectMountDestinations: ["/workspace-dev"]
    };
  }

  let pushedConfig = "";
  async function capability(name) {
    const handler = getCapability(name);
    const save = getCapability("sandbox:config:save");
    if (typeof handler !== "function" || typeof save !== "function") throw new Error(SANDBOX_UNAVAILABLE);
    const desired = desiredSandboxConfig();
    const key = JSON.stringify(desired);
    if (key !== pushedConfig) {
      await save(desired);
      pushedConfig = key;
    }
    return handler;
  }

  async function call(name, args = {}) {
    return (await capability(name))(args);
  }

  // At startup, so the sandbox plugin's routes and other plugins see Nova's container.
  async function syncSandboxConfig() {
    try {
      await capability("sandbox:config");
      return true;
    } catch {
      return false;
    }
  }

  async function ensureObserverToolContainer() {
    return call("sandbox:ensure-container");
  }

  async function runObserverToolContainerNode(script, payload = {}, { timeoutMs = 60000 } = {}) {
    return call("sandbox:exec-node", { script, payload, timeoutMs });
  }

  return {
    call,
    ensureObserverToolContainer,
    normalizeDockerComparePath,
    runObserverToolContainerNode,
    syncSandboxConfig
  };
}
