import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createGenesisPluginManager } from "genesis-runtime/plugin-system";
import createModelProviderPlugin from "../../../_catalog/genesis-plugins/core/model-provider/model-provider-plugin.js";
import { AGENT_BRAINS } from "./observer-core-state.js";
import { createBrainRegistrySync, novaBrainsToRegistry, registryToNovaBrains } from "./brain-registry-sync.js";

const novaConfig = () => ({
  enabledIds: ["intake", "worker", "gpu-coder"],
  builtIn: [{ id: "worker", model: "qwen3:8b" }],
  endpoints: {
    local: { label: "Local Ollama", provider: "ollama", baseUrl: "http://127.0.0.1:11434", apiKeyEnv: "", apiKeyHandle: "" },
    box: { label: "GPU box", provider: "ollama", baseUrl: "http://192.168.0.50:11434", apiKeyEnv: "", apiKeyHandle: "" },
    cloud: { label: "Cloud", provider: "openai-compatible", baseUrl: "https://api.example.com/v1", apiKeyEnv: "CLOUD_KEY", apiKeyHandle: "" }
  },
  assignments: { intake: "local", worker: "box", helper: "local", "gpu-coder": "box" },
  custom: [{ id: "gpu-coder", label: "GPU Coder", kind: "worker", model: "qwen3:14b", endpointId: "box", queueLane: "", specialty: "code", toolCapable: true, cronCapable: false, description: "Coder", numGpu: 99 }]
});

test("Nova brain config and the registry convert both ways", () => {
  const registry = novaBrainsToRegistry(novaConfig(), AGENT_BRAINS);
  const byId = Object.fromEntries(registry.brains.map((brain) => [brain.id, brain]));
  assert.deepEqual(Object.keys(byId), ["intake", "worker", "helper", "gpu-coder"]);
  assert.equal(byId.worker.model, "qwen3:8b");
  assert.equal(byId.worker.endpointId, "box");
  assert.equal(byId.worker.cronCapable, true);
  assert.equal(byId.helper.enabled, false);
  assert.equal(byId["gpu-coder"].numGpu, 99);
  assert.equal(registry.endpoints.cloud.apiKeyEnv, "CLOUD_KEY");

  const back = registryToNovaBrains(registry, AGENT_BRAINS);
  assert.deepEqual(back.enabledIds, ["intake", "worker", "gpu-coder"]);
  assert.deepEqual(back.assignments, { intake: "local", worker: "box", helper: "local", "gpu-coder": "box" });
  assert.deepEqual(back.builtIn.find((entry) => entry.id === "worker"), { id: "worker", model: "qwen3:8b" });
  assert.equal(back.custom.length, 1);
  assert.equal(back.custom[0].specialty, "code");
  assert.equal(back.endpoints.box.baseUrl, "http://192.168.0.50:11434");
});

async function withModelProvider(run) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nova-brains-"));
  const manager = createGenesisPluginManager({ fs, path, runtimeRoot: root, profile: {}, getAppConfig: () => ({}) });
  let sync;
  let observerConfig = { brains: novaConfig(), other: "kept" };
  const changes = [];
  manager.use(createModelProviderPlugin);
  manager.use(() => ({
    id: "nova-runtime", name: "Nova", version: "0.0.0",
    manifest: {
      schemaVersion: 1,
      permissions: { routes: false, uiPanels: false, data: false, capabilities: [], hooks: ["brain:registry:changed"], runtimeContext: [], tools: [] },
      compatibility: { coreApiMin: "1.7.0", coreApiMax: "" },
      dependencies: { requiredCapabilities: [], optionalCapabilities: ["brain:registry", "brain:registry:save"] },
      security: { isolation: "inprocess" }
    },
    init(api) {
      sync = createBrainRegistrySync({
        getCapability: (name) => api.getCapability(name),
        getObserverConfig: () => observerConfig,
        setObserverBrains: (brains) => { observerConfig = { ...observerConfig, brains }; changes.push(brains); },
        agentBrains: AGENT_BRAINS
      });
      api.addHook("brain:registry:changed", (payload) => { sync.onRegistryChanged(payload); return payload; });
    }
  }));
  try {
    await manager.initialize();
    await run({ manager, sync, config: () => observerConfig, changes });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

test("a fresh model-provider registry is seeded from Nova, and catalog plugins see Nova's brains", async () => {
  await withModelProvider(async ({ manager, sync, config }) => {
    assert.deepEqual((await sync.reconcile()).source, "seeded");
    const brains = await manager.getCapability("brain:list")({});
    assert.deepEqual(brains.map((brain) => brain.id).sort(), ["gpu-coder", "intake", "worker"]);
    const worker = await manager.getCapability("brain:get")({ brainId: "worker" });
    assert.equal(worker.model, "qwen3:8b");
    assert.equal(worker.baseUrl, "http://192.168.0.50:11434");
    assert.equal(worker.cronCapable, true);
    const registry = await manager.getCapability("brain:registry")();
    assert.equal(registry.endpoints.cloud.apiKeyEnv, "CLOUD_KEY");
    assert.equal(config().other, "kept");
    // A second start reads the registry instead of seeding again.
    assert.equal((await sync.reconcile()).source, "registry");
  });
});

test("Brains tab saves reach the registry; registry edits reach Nova", async () => {
  await withModelProvider(async ({ manager, sync, config }) => {
    await sync.reconcile();
    // Nova saves a new worker model (what saveObserverConfig does after the Brains tab).
    config().brains.builtIn = [{ id: "worker", model: "gemma4:26b" }];
    assert.equal(await sync.pushFromConfig(), true);
    assert.equal(await sync.pushFromConfig(), false, "unchanged config is not saved again");
    assert.equal((await manager.getCapability("brain:get")({ brainId: "worker" })).model, "gemma4:26b");

    // Someone edits the registry directly (model-provider's routes); Nova's view follows.
    const registry = await manager.getCapability("brain:registry")();
    registry.brains = registry.brains.map((brain) => (brain.id === "helper" ? { ...brain, enabled: true, model: "qwen3:1.7b" } : brain));
    await manager.getCapability("brain:registry:save")(registry);
    assert.ok(config().brains.enabledIds.includes("helper"));
    assert.deepEqual(config().brains.builtIn.find((entry) => entry.id === "helper"), { id: "helper", model: "qwen3:1.7b" });
  });
});

test("without model-provider Nova keeps its own brain config", async () => {
  const sync = createBrainRegistrySync({ getCapability: () => null, getObserverConfig: () => ({ brains: novaConfig() }), setObserverBrains: () => assert.fail("must not change") });
  assert.deepEqual(await sync.reconcile(), { active: false, source: "nova" });
  assert.equal(await sync.pushFromConfig(), false);
});
