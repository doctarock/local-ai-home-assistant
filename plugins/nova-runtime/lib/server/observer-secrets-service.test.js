import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createObserverSecretsService } from "./observer-secrets-service.js";

// An in-memory OS keychain: service -> account -> password.
function fakeKeychain(seed = {}) {
  const services = new Map(Object.entries(seed).map(([service, entries]) => [service, new Map(Object.entries(entries))]));
  const of = (service) => {
    if (!services.has(service)) services.set(service, new Map());
    return services.get(service);
  };
  return {
    services,
    async setPassword(service, account, password) { of(service).set(account, password); },
    async getPassword(service, account) { return of(service).get(account) ?? null; },
    async deletePassword(service, account) { return of(service).delete(account); },
    async findCredentials(service) { return [...of(service)].map(([account, password]) => ({ account, password })); }
  };
}

// The catalog secrets plugin's capabilities over the same keychain.
function catalogCapabilities(keychain) {
  return {
    "secrets:get": async ({ handle }) => keychain.getPassword("genesis-runtime", handle),
    "secrets:set": async ({ handle, value }) => { await keychain.setPassword("genesis-runtime", handle, value); return { handle, hasSecret: true }; },
    "secrets:delete": async ({ handle }) => ({ handle, deleted: await keychain.deletePassword("genesis-runtime", handle) })
  };
}

async function withMarker(run) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nova-secrets-"));
  try {
    await run(path.join(root, "secrets-migration.json"));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

test("old Nova keychain entries move to the secrets plugin once, and stay in the old service", async () => {
  await withMarker(async (markerPath) => {
    const keychain = fakeKeychain({
      "nova-observer": { "mail/agent/nova/password": "mail-pass", "retrieval/qdrant/api-key": "old-qdrant" },
      "genesis-runtime": { "retrieval/qdrant/api-key": "set-in-genesis" }
    });
    const capabilities = catalogCapabilities(keychain);
    const secrets = createObserverSecretsService({ getCapability: (name) => capabilities[name], keychain, fs, markerPath });

    const result = await secrets.migrateLegacySecrets();
    assert.deepEqual(result, { migrated: true, copied: ["mail/agent/nova/password"], skipped: ["retrieval/qdrant/api-key"] });
    assert.equal(await secrets.getSecret("mail/agent/nova/password"), "mail-pass");
    assert.equal(await secrets.getSecret("retrieval/qdrant/api-key"), "set-in-genesis", "an entry already in the catalog wins");
    assert.equal(keychain.services.get("nova-observer").get("mail/agent/nova/password"), "mail-pass", "old entries are left for the old install");

    const marker = JSON.parse(await fs.readFile(markerPath, "utf8"));
    assert.equal(marker.from, "nova-observer");
    assert.ok(!JSON.stringify(marker).includes("mail-pass"), "the marker holds handles, never values");

    // Deleted here stays deleted: the old service is not read again.
    await secrets.deleteSecret("mail/agent/nova/password");
    assert.equal((await secrets.migrateLegacySecrets()).reason, "already migrated");
    assert.equal(await secrets.hasSecret("mail/agent/nova/password"), false);
  });
});

test("Nova reads and writes the secrets plugin's entries", async () => {
  await withMarker(async (markerPath) => {
    const keychain = fakeKeychain();
    const capabilities = catalogCapabilities(keychain);
    const secrets = createObserverSecretsService({ getCapability: (name) => capabilities[name], keychain, fs, markerPath });
    assert.equal(secrets.serviceName, "genesis-runtime");
    assert.deepEqual(await secrets.setSecret("WordPress/Site/Blog/Shared-Secret", "s1"), { handle: "wordpress/site/blog/shared-secret", hasSecret: true });
    assert.equal(keychain.services.get("genesis-runtime").get("wordpress/site/blog/shared-secret"), "s1");
    assert.equal(keychain.services.get("nova-observer")?.size || 0, 0);
    assert.deepEqual(await secrets.deleteSecret("wordpress/site/blog/shared-secret"), { handle: "wordpress/site/blog/shared-secret", deleted: true });
    await assert.rejects(secrets.setSecret("x", ""), /secret value is required/);
  });
});

test("without the secrets plugin, Nova keeps using its old keychain entries", async () => {
  const keychain = fakeKeychain({ "nova-observer": { "mail/agent/nova/password": "mail-pass" } });
  const secrets = createObserverSecretsService({ getCapability: () => null, keychain });
  assert.equal(secrets.serviceName, "nova-observer");
  assert.equal(await secrets.getSecret("mail/agent/nova/password"), "mail-pass");
  await secrets.setSecret("iot/ha/token", "t1");
  assert.equal(keychain.services.get("nova-observer").get("iot/ha/token"), "t1");
  assert.equal((await secrets.migrateLegacySecrets()).migrated, false);
});
