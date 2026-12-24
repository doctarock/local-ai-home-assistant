// Nova's secrets live in the catalog "secrets" plugin (OS keychain, service "genesis-runtime"),
// so catalog plugins (retrieval, mail, homeassistant ...) and Nova read the same entries.
//
// Nova used to keep them under its own keychain service, "nova-observer". migrateLegacySecrets
// copies every entry from there that the catalog store lacks, once, and records it in a marker
// file. The old entries are left in place: the old Nova install still reads them. After the
// migration Nova never reads the old service again, so a secret deleted here stays deleted.
//
// Without the secrets plugin, Nova falls back to the old service so secrets keep working.
import keytar from "keytar";

const LEGACY_SERVICE_NAME = "nova-observer";

export function normalizeSecretHandle(value = "") {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._:/-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function createObserverSecretsService({
  getCapability = () => null,
  keychain = keytar,
  legacyServiceName = LEGACY_SERVICE_NAME,
  fs = null,
  markerPath = ""
} = {}) {
  function assertSecretHandle(value = "") {
    const handle = normalizeSecretHandle(value);
    if (!handle) {
      throw new Error("secret handle is required");
    }
    return handle;
  }

  // The catalog secrets capabilities, or null when the plugin isn't loaded.
  function catalog() {
    const get = getCapability("secrets:get");
    const set = getCapability("secrets:set");
    const remove = getCapability("secrets:delete");
    return typeof get === "function" && typeof set === "function" && typeof remove === "function"
      ? { get, set, remove }
      : null;
  }

  async function setSecret(handle = "", value = "") {
    const normalizedHandle = assertSecretHandle(handle);
    const normalizedValue = String(value || "");
    if (!normalizedValue) {
      throw new Error("secret value is required");
    }
    const store = catalog();
    if (store) {
      await store.set({ handle: normalizedHandle, value: normalizedValue });
    } else {
      await keychain.setPassword(legacyServiceName, normalizedHandle, normalizedValue);
    }
    return {
      handle: normalizedHandle,
      hasSecret: true
    };
  }

  async function getSecret(handle = "") {
    const normalizedHandle = assertSecretHandle(handle);
    const store = catalog();
    return store
      ? (await store.get({ handle: normalizedHandle })) || null
      : keychain.getPassword(legacyServiceName, normalizedHandle);
  }

  async function hasSecret(handle = "") {
    const value = await getSecret(handle);
    return Boolean(String(value || ""));
  }

  async function deleteSecret(handle = "") {
    const normalizedHandle = assertSecretHandle(handle);
    const store = catalog();
    const deleted = store
      ? (await store.remove({ handle: normalizedHandle }))?.deleted === true
      : (await keychain.deletePassword(legacyServiceName, normalizedHandle)) === true;
    return {
      handle: normalizedHandle,
      deleted
    };
  }

  async function readMarker() {
    if (!fs || !markerPath) return null;
    try {
      return JSON.parse(await fs.readFile(markerPath, "utf8"));
    } catch {
      return null;
    }
  }

  // Once: copy the old service's entries the catalog store doesn't have. Returns what it did;
  // values are never logged or written anywhere but the keychain.
  async function migrateLegacySecrets() {
    const store = catalog();
    if (!store) return { migrated: false, reason: "secrets plugin not available" };
    const marker = await readMarker();
    if (marker?.migratedAt) return { migrated: false, reason: "already migrated", copied: [], skipped: [] };
    if (typeof keychain.findCredentials !== "function") return { migrated: false, reason: "keychain cannot list entries" };
    const entries = await keychain.findCredentials(legacyServiceName);
    const copied = [];
    const skipped = [];
    for (const entry of Array.isArray(entries) ? entries : []) {
      const handle = normalizeSecretHandle(entry?.account);
      const value = String(entry?.password || "");
      if (!handle || !value) continue;
      if (String((await store.get({ handle })) || "")) {
        skipped.push(handle);
        continue;
      }
      await store.set({ handle, value });
      copied.push(handle);
    }
    if (fs && markerPath) {
      await fs.writeFile(markerPath, `${JSON.stringify({ migratedAt: Date.now(), from: legacyServiceName, copied, skipped }, null, 2)}\n`, "utf8");
    }
    return { migrated: true, copied, skipped };
  }

  function buildWordPressSharedSecretHandle(siteId = "") {
    return assertSecretHandle(`wordpress/site/${siteId}/shared-secret`);
  }

  function buildMailAgentPasswordHandle(agentId = "") {
    return assertSecretHandle(`mail/agent/${agentId}/password`);
  }

  function buildQdrantApiKeyHandle() {
    return assertSecretHandle("retrieval/qdrant/api-key");
  }

  return {
    get serviceName() {
      return catalog() ? "genesis-runtime" : legacyServiceName;
    },
    normalizeSecretHandle,
    buildWordPressSharedSecretHandle,
    buildMailAgentPasswordHandle,
    buildQdrantApiKeyHandle,
    migrateLegacySecrets,
    setSecret,
    getSecret,
    hasSecret,
    deleteSecret
  };
}
