// Nova's brains live in the catalog model-provider's registry (brain:registry), the one list every
// plugin's brain:* calls use. Nova's code and Brains tab still read the familiar
// observerConfig.brains shape (enabledIds, builtIn overrides, endpoints, assignments, custom),
// which is now derived from the registry:
//
//   startup   - a registry that has never held Nova's brains (only model-provider's placeholder
//               "default" brain) is seeded from observerConfig.brains; otherwise
//               observerConfig.brains is rebuilt from the registry
//   Nova save - after saveObserverConfig (Brains tab), observerConfig.brains is written back
//   external  - brain:registry:changed (model-provider's own routes) rebuilds observerConfig.brains
//
// Without model-provider, Nova keeps using observerConfig.brains on its own, as before.

const PLACEHOLDER_BRAIN_ID = "default";

function plainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function numGpuOf(value) {
  return value != null && Number.isInteger(Number(value)) ? Number(value) : null;
}

// observerConfig.brains -> { endpoints, brains } for brain:registry:save.
export function novaBrainsToRegistry(novaBrains = {}, agentBrains = []) {
  const config = plainObject(novaBrains);
  const endpoints = {};
  for (const [id, entry] of Object.entries(plainObject(config.endpoints))) {
    endpoints[id] = {
      id,
      label: String(entry?.label || id),
      provider: String(entry?.provider || "ollama"),
      baseUrl: String(entry?.baseUrl || ""),
      apiKeyHandle: String(entry?.apiKeyHandle || ""),
      apiKeyEnv: String(entry?.apiKeyEnv || "")
    };
  }
  if (!endpoints.local) endpoints.local = { id: "local", label: "Local Ollama", provider: "ollama", baseUrl: "", apiKeyHandle: "", apiKeyEnv: "" };
  const assignments = plainObject(config.assignments);
  const builtInIds = new Set(agentBrains.map((brain) => brain.id));
  const configuredEnabled = Array.isArray(config.enabledIds) ? config.enabledIds.map(String) : [];
  const enabledIds = new Set(configuredEnabled.length ? configuredEnabled : ["intake", "worker"]);
  const overrides = new Map((Array.isArray(config.builtIn) ? config.builtIn : []).map((entry) => [String(entry?.id || ""), entry]));
  const endpointFor = (id, fallback = "local") => {
    const endpointId = String(assignments[id] || fallback || "local");
    return endpoints[endpointId] ? endpointId : "local";
  };
  const brains = agentBrains.map((brain) => {
    const override = overrides.get(brain.id) || {};
    const numGpu = numGpuOf(override.numGpu ?? brain.numGpu);
    return {
      id: brain.id,
      label: brain.label,
      kind: brain.kind,
      model: String(override.model || brain.model),
      specialty: String(brain.specialty || ""),
      description: String(brain.description || ""),
      toolCapable: brain.toolCapable === true,
      cronCapable: brain.cronCapable === true,
      queueLane: String(brain.queueLane || ""),
      numGpu,
      enabled: enabledIds.has(brain.id),
      endpointId: endpointFor(brain.id)
    };
  });
  for (const entry of Array.isArray(config.custom) ? config.custom : []) {
    const id = String(entry?.id || "").trim();
    if (!id || builtInIds.has(id) || !String(entry?.model || "").trim()) continue;
    brains.push({
      id,
      label: String(entry.label || id),
      kind: String(entry.kind || "worker"),
      model: String(entry.model),
      specialty: String(entry.specialty || ""),
      description: String(entry.description || ""),
      toolCapable: entry.toolCapable === true,
      cronCapable: entry.cronCapable === true,
      queueLane: String(entry.queueLane || ""),
      numGpu: numGpuOf(entry.numGpu),
      enabled: enabledIds.has(id),
      endpointId: endpointFor(id, entry.endpointId)
    });
  }
  return { endpoints, brains };
}

// { endpoints, brains } from brain:registry -> observerConfig.brains.
export function registryToNovaBrains(registry = {}, agentBrains = []) {
  const builtInIds = new Set(agentBrains.map((brain) => brain.id));
  const endpoints = {};
  for (const [id, entry] of Object.entries(plainObject(registry.endpoints))) {
    endpoints[id] = {
      label: String(entry?.label || id),
      provider: String(entry?.provider || "ollama"),
      baseUrl: String(entry?.baseUrl || ""),
      apiKeyEnv: String(entry?.apiKeyEnv || ""),
      apiKeyHandle: String(entry?.apiKeyHandle || "")
    };
  }
  const brains = (Array.isArray(registry.brains) ? registry.brains : []).filter((brain) => brain?.id && brain.id !== PLACEHOLDER_BRAIN_ID);
  const assignments = {};
  const builtIn = [];
  const custom = [];
  for (const brain of brains) {
    assignments[brain.id] = String(brain.endpointId || "local");
    const numGpu = numGpuOf(brain.numGpu);
    if (builtInIds.has(brain.id)) {
      builtIn.push({ id: brain.id, model: String(brain.model), ...(numGpu != null ? { numGpu } : {}) });
      continue;
    }
    custom.push({
      id: brain.id,
      label: String(brain.label || brain.id),
      kind: ["intake", "worker", "helper"].includes(brain.kind) ? brain.kind : "worker",
      model: String(brain.model),
      endpointId: String(brain.endpointId || "local"),
      queueLane: String(brain.queueLane || ""),
      specialty: String(brain.specialty || ""),
      toolCapable: brain.toolCapable === true,
      cronCapable: brain.cronCapable === true,
      description: String(brain.description || ""),
      ...(numGpu != null ? { numGpu } : {})
    });
  }
  return {
    enabledIds: brains.filter((brain) => brain.enabled !== false).map((brain) => brain.id),
    builtIn,
    endpoints,
    assignments,
    custom
  };
}

function holdsNovaBrains(registry = {}, agentBrains = []) {
  const ids = new Set((Array.isArray(registry.brains) ? registry.brains : []).map((brain) => brain?.id));
  return agentBrains.some((brain) => ids.has(brain.id));
}

const comparable = (value) => JSON.stringify(value ?? null);

export function createBrainRegistrySync({
  getCapability,
  getObserverConfig,
  setObserverBrains,
  agentBrains = [],
  logger = console
} = {}) {
  let active = false;
  let lastPushed = "";

  const capability = (name) => {
    const handler = getCapability?.(name);
    return typeof handler === "function" ? handler : null;
  };

  function applyRegistry(registry = {}) {
    const next = registryToNovaBrains(registry, agentBrains);
    const current = getObserverConfig()?.brains || {};
    // Nova-only brain settings outside the shared fields are kept.
    const merged = { ...current, ...next };
    if (comparable(merged) !== comparable(current)) setObserverBrains(merged);
  }

  // Called once model-provider is up (runtime:startup).
  async function reconcile() {
    const read = capability("brain:registry");
    const save = capability("brain:registry:save");
    if (!read || !save) {
      active = false;
      return { active, source: "nova" };
    }
    active = true;
    const registry = await read();
    if (!holdsNovaBrains(registry, agentBrains)) {
      const seeded = novaBrainsToRegistry(getObserverConfig()?.brains, agentBrains);
      lastPushed = comparable(seeded);
      applyRegistry(await save(seeded));
      return { active, source: "seeded" };
    }
    applyRegistry(registry);
    return { active, source: "registry" };
  }

  // After Nova saves its config (Brains tab).
  async function pushFromConfig() {
    const save = capability("brain:registry:save");
    if (!active || !save) return false;
    const next = novaBrainsToRegistry(getObserverConfig()?.brains, agentBrains);
    const key = comparable(next);
    if (key === lastPushed) return false;
    lastPushed = key;
    try {
      applyRegistry(await save(next));
      return true;
    } catch (error) {
      logger?.warn?.(`[nova] brain registry save failed: ${error?.message || error}`);
      throw error;
    }
  }

  // brain:registry:changed from model-provider.
  function onRegistryChanged(payload = {}) {
    if (!active || !payload?.registry) return;
    applyRegistry(payload.registry);
  }

  return { reconcile, pushFromConfig, onRegistryChanged, isActive: () => active };
}
