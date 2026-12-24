// Nova host. Nova is a Genesis application: this file only wires the vendored Genesis runtime
// (plugin manager, admin security, HTTP hooks, profiles) to Nova's web UI. Everything Nova does
// lives in plugins: catalog plugins under plugins/_catalog (installed by `npm run plugins:sync`)
// and Nova's own plugins under plugins/nova-*.
//
// Modelled on the Genesis reference server (vendor/genesis-runtime, core 1.11) and Speck's host.

import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createAdminSecurity } from "genesis-runtime/admin-security";
import { createHttpHooks } from "genesis-runtime/http-hooks";
import { initializePluginManager } from "genesis-runtime/plugin-loader";
import { loadActiveProfile, getActiveProfile } from "genesis-runtime/profile-manager";

const NOVA_VERSION = "2.0.0-alpha.0";
const rootDir = path.dirname(fileURLToPath(import.meta.url));
const dataRoot = path.resolve(process.env.NOVA_DATA_DIR || path.join(rootDir, "runtime-data"));
const pluginRuntimeRoot = path.join(dataRoot, "plugins");
const port = Number(process.env.PORT || 3220);
const host = String(process.env.NOVA_HOST || "127.0.0.1");

const sseClients = new Set();

function broadcast(message) {
  const text = String(message ?? "").trim();
  if (!text) return;
  console.log(text);
  const payload = `data: ${JSON.stringify({ message: text, at: Date.now() })}\n\n`;
  for (const client of sseClients) client.write(payload);
}

// Host app config, read by plugins with api.getAppConfig(). Settings only, never secrets.
// Defaults first; runtime-data/app-config.json (or NOVA_CONFIG_FILE) overrides them per section.
const APP_CONFIG_DEFAULTS = {
  // nova-runtime writes its lessons into the catalog memory plugin itself (with more detail than
  // the standard task record carries: the repeated tool calls, the repair note) and adds them to
  // the worker prompt, so the plugin's own task-record lessons stay off to avoid duplicates.
  memory: { taskLessons: false },
  // Where plugins/nova-runtime/lib/run-harness-checks.js writes its reports; the developer-tools
  // Flight Recorder tab reads them from here.
  developerTools: { harnessReportDir: path.join(dataRoot, "harness") }
};

function withAppConfigDefaults(config = {}) {
  const merged = { ...APP_CONFIG_DEFAULTS, ...config };
  for (const [section, defaults] of Object.entries(APP_CONFIG_DEFAULTS)) {
    const value = config[section];
    merged[section] = value && typeof value === "object" && !Array.isArray(value) ? { ...defaults, ...value } : defaults;
  }
  return merged;
}

async function loadAppConfig() {
  const named = String(process.env.NOVA_CONFIG_FILE || process.env.GENESIS_CONFIG_FILE || "").trim();
  const configPath = named || path.join(dataRoot, "app-config.json");
  try {
    const parsed = JSON.parse(await fs.readFile(configPath, "utf8"));
    return withAppConfigDefaults(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {});
  } catch (error) {
    if (error?.code === "ENOENT" && !named) return withAppConfigDefaults();
    throw new Error(`could not read app config ${configPath}: ${error.message}`);
  }
}

async function main() {
  await fs.mkdir(pluginRuntimeRoot, { recursive: true });
  await fs.mkdir(path.join(rootDir, "plugins"), { recursive: true });
  const appConfig = Object.freeze(await loadAppConfig());

  const profile = await loadActiveProfile({
    fs,
    rootDir,
    preferencePath: path.join(dataRoot, "profile-selection.json"),
    logger: console
  });

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "12mb" }));

  app.get("/events/logs", (req, res) => {
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.flushHeaders?.();
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
  });

  let pluginManagerRef = null;
  // nova-runtime attaches here once it loads, so admin security can see Nova's voice-lock state.
  const novaBridge = { getVoiceProfileCount: () => 0, isVoiceLockDisabled: () => false };
  const adminSecurity = createAdminSecurity({
    port,
    isPublicRoute: (routePath) => pluginManagerRef?.isPublicRoute?.(routePath) === true,
    // Genesis admin security has no voice-lock switch of its own (Nova's had isVoiceLockDisabled);
    // with the lock disabled, report no voice profiles so the UI is not voice-locked.
    getVoiceProfileCount: () => (novaBridge.isVoiceLockDisabled() ? 0 : novaBridge.getVoiceProfileCount())
  });
  adminSecurity.registerAdminSecurityMiddleware(app);

  // Services only the Nova host provides, offered to nova-runtime as host capabilities.
  const hostCapabilities = {
    "nova-host:context": () => ({
      appRoot: rootDir,
      dataRoot,
      publicRoot: path.join(rootDir, "public"),
      pluginRuntimeRoot,
      profileSelectionPath: path.join(dataRoot, "profile-selection.json"),
      inputRoot: path.resolve(process.env.NOVA_INPUT_DIR || path.join(dataRoot, "input")),
      outputRoot: path.resolve(process.env.NOVA_OUTPUT_DIR || path.join(dataRoot, "output")),
      workspaceRoot: rootDir,
      port,
      adminSecurity: {
        adminUiToken: adminSecurity.adminUiToken,
        validateAdminRequest: adminSecurity.validateAdminRequest,
        validateUnlockedAdminRequest: adminSecurity.validateUnlockedAdminRequest
      },
      regressions: {
        listRegressionSuites: (context) => pluginManagerRef?.listRegressionSuites?.(context) || [],
        runInternalRegressionCase: (testCase, context) => pluginManagerRef?.runInternalRegressionCase?.(testCase, context)
      }
    }),
    "nova-host:attach": (bridge = {}) => {
      if (typeof bridge.getVoiceProfileCount === "function") novaBridge.getVoiceProfileCount = bridge.getVoiceProfileCount;
      if (typeof bridge.isVoiceLockDisabled === "function") novaBridge.isVoiceLockDisabled = bridge.isVoiceLockDisabled;
      return true;
    }
  };

  const { pluginManager, pluginLoadErrors } = await initializePluginManager({
    app,
    broadcast,
    fs,
    getAppConfig: () => appConfig,
    pathModule: path,
    profile,
    pluginRuntimeRoot,
    rootDir,
    // Nova-era plugins read host services from the runtime context. nova-runtime publishes
    // its services here with api.setRuntimeContext(); the host only seeds the basics.
    runtimeContext: { novaVersion: NOVA_VERSION, dataRoot },
    hostCapabilities,
    validateAdminRequest: adminSecurity.validateAdminRequest
  });
  pluginManagerRef = pluginManager;

  const httpHooks = createHttpHooks({ getPluginManager: () => pluginManager });
  app.use(httpHooks.requestTrackingMiddleware);

  await pluginManager.registerRoutes();

  // Static files come after plugin routes (Genesis 1.8), so a plugin may serve "/" itself.
  app.use("/observer-compat", express.static(path.join(rootDir, "vendor", "genesis-runtime", "observer-compat")));
  app.use("/vendor/three", express.static(path.join(rootDir, "node_modules", "three")));
  app.use("/vendor/fonts", express.static(path.join(rootDir, "node_modules", "@fontsource")));
  app.use(express.static(path.join(rootDir, "public")));

  const startedAt = Date.now();
  const coreVersion = JSON.parse(
    await fs.readFile(path.join(rootDir, "vendor", "genesis-runtime", "package.json"), "utf8")
  ).version;
  app.get("/api/runtime/status", (_req, res) => {
    res.json({
      ok: true,
      app: "nova",
      novaVersion: NOVA_VERSION,
      coreVersion,
      nodeVersion: process.version,
      uptimeMs: Date.now() - startedAt,
      profile: { id: getActiveProfile().id, name: getActiveProfile().name },
      pluginLoadErrors
    });
  });
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.get("/api/compat", (_req, res) => {
    res.json({ ok: true, contract: "nova-observer/observer-compat", mountPath: "/observer-compat" });
  });

  await pluginManager.startLifecycle?.();

  const server = app.listen(port, host, () => {
    console.log(`[nova] listening on http://${host}:${port} (profile: ${profile.id}, data: ${dataRoot})`);
    if (pluginLoadErrors.length) {
      console.warn(`[nova] ${pluginLoadErrors.length} plugin load error(s):`);
      for (const error of pluginLoadErrors) console.warn(`  - ${error}`);
    }
  });

  let closing = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    console.log(`[nova] ${signal}; shutting down`);
    for (const client of sseClients) client.end();
    server.close(async () => {
      await pluginManager.shutdown("nova-host-shutdown");
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("[nova] fatal startup error:", error);
  process.exit(1);
});
