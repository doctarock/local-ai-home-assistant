// Nova's engine, as a factory the nova-runtime Genesis plugin calls.
//
// Generated once from latest Nova's server.js by scripts/build-nova-core.mjs, then maintained
// by hand. The Genesis host owns the HTTP server, static files, admin security, profiles and
// the plugin manager; everything else here is Nova as it was.

import { createGenesisPluginManagerAdapter } from "./genesis-adapter.js";
import { startNovaLifecycle } from "./nova-lifecycle.js";
import { registerIntakeRoutingRoutes } from "./server/intake-routing-domain.js";
import { registerQueueEngineRoutes } from "./server/queue-engine-domain.js";
import { registerWorkerExecutionRoutes } from "./server/worker-execution-domain.js";
import { registerRuntimeRoutes } from "./server/runtime-domain.js";
import { registerObserverConfigRoutes } from "./server/observer-config-domain.js";
import { registerCronRoutes } from "./server/cron-domain.js";
import { initializeObserverRuntime, runDeferredObserverRuntimeInitialization } from "./server/observer-bootstrap-service.js";
import crypto from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { createRequire } from "module";
import { buildRegressionSuiteDefinitions, removeSeededRegressionFixtures, seedRegressionFixtures } from "./server/regression-suites.js";
import {
  createSkillLibraryService,
  ensureClawhubCommandSucceeded,
  sanitizeSkillSlug
} from "./server/skill-library.js";
import { createToolConfigService } from "./server/tool-config-service.js";
import { createToolLoopDiagnosticsHelpers } from "./server/tool-loop-diagnostics.js";
import { createInternalRegressionRunner } from "./server/internal-regression-runner.js";
import { createRegressionCaseRunners } from "./server/regression-case-runners.js";
import { createRegressionOrchestrator } from "./server/regression-orchestrator.js";
import {
  buildRegressionFailure,
  createLooksLikeLowSignalPlannerTaskMessage
} from "./server/regression-utils.js";
import { createObserverSandboxService } from "./server/observer-sandbox-service.js";
import { createSandboxIoService } from "./server/sandbox-io-service.js";
import { createSandboxStateStore } from "./server/sandbox-state-store.js";
import { createSandboxWorkspaceService } from "./server/sandbox-workspace-service.js";
import { createWorkspaceTransactionService } from "./server/workspace-transaction-service.js";
import { createTaskFlightRecorderService } from "./server/task-flight-recorder-service.js";
import { createMemoryTrustDomain } from "./server/memory-trust-domain.js";
import {
  AGENT_BRAINS,
  SIMPLE_STATE_DIRECTIVE_FILE_NAME,
  SIMPLE_STATE_DIRECTIVE_TEXT,
  SIMPLE_STATE_PROJECT_NAME,
  SIMPLE_STATE_TODAY_TEXT,
  WORKER_DECISION_JSON_SCHEMA,
  WORKER_TOOL_CALL_JSON_SCHEMA,
  createInitialDocumentRulesState,
  createInitialMailState,
  createInitialMailWatchRulesState,
  createInitialObserverConfig,
  createInitialObserverLanguage,
  createInitialOpportunityScanState,
  createInitialVoicePatternStore,
  normalizeProjectsConfigForBootstrap
} from "./server/observer-core-state.js";
import {
  buildSemanticMap,
  formatSemanticForModel
} from "./server/output-semantic-compression.js";
import { createObserverOutputSemanticUtils } from "./server/observer-output-semantic-utils.js";
import {
  compactTaskText,
  getCalendarSummaryScopeFromMessage,
  intakeMessageExplicitlyRequestsScheduling,
  isActivitySummaryRequest,
  isCalendarSummaryRequest,
  isCapabilityCheckRequest,
  isCompletionSummaryRequest,
  isDailyBriefingRequest,
  isDateRequest,
  isDocumentOverviewRequest,
  isFailureSummaryRequest,
  isFinanceSummaryRequest,
  isHelpRequest,
  isInboxSummaryRequest,
  isLightweightPlannerReplyRequest,
  isMailStatusRequest,
  isOutputStatusRequest,
  isProjectStatusRequest,
  isQueueStatusRequest,
  isScheduledJobsRequest,
  isSystemStatusRequest,
  isTimeRequest,
  isTodayInboxSummaryRequest,
  isUserIdentityRequest,
  looksLikeCapabilityRefusalCompletionSummary,
  looksLikeFileListSummary,
  looksLikeLowSignalCompletionSummary,
  looksLikeFollowUpMessage,
  normalizeIntakeReplyText,
  normalizeSummaryComparisonText,
  shapePlannerTaskMessage
} from "./server/observer-request-heuristics.js";
import { createToolLoopRepairHelpers } from "./server/tool-loop-repair-helpers.js";
import { createObserverPromptUtils } from "./server/observer-prompt-utils.js";
import { createObserverNativeResponseHelpers } from "./server/observer-native-response-helpers.js";
import { createObserverNativeSupport } from "./server/observer-native-support.js";
import {
  OBSERVER_INTAKE_TOOLS,
  buildObserverToolCatalog,
  createObserverIntakeToolExecutor
} from "./server/observer-intake-tooling.js";
import { createObserverWorkerPrompting } from "./server/observer-worker-prompting.js";
import { createObserverQueueDispatchSelection } from "./server/observer-queue-dispatch-selection.js";
import { createObserverExecutionRunner } from "./server/observer-execution-runner.js";
import { createObserverQueueProcessor } from "./server/observer-queue-processor.js";
import { createObserverTaskExecutionSupport } from "./server/observer-task-execution-support.js";
import { createObserverIntakePreflight } from "./server/observer-intake-preflight.js";
import { createObserverEscalationReview } from "./server/observer-escalation-review.js";
import { createObserverQueuedTaskPrompting } from "./server/observer-queued-task-prompting.js";
import { createObserverWaitingTaskHandling } from "./server/observer-waiting-task-handling.js";
import { createObserverWorkspaceTracking } from "./server/observer-workspace-tracking.js";
import { createObserverRuntimeFileCron } from "./server/observer-runtime-file-cron.js";
import { createObserverSecretsService } from "./server/observer-secrets-service.js";
import { createObserverBrainConfigDomain } from "./server/observer-brain-config.js";
import { createObserverConfigSecretsDomain } from "./server/observer-config-secrets-domain.js";
import { createObserverDocumentDomain } from "./server/observer-document-domain.js";
import { createObserverFailureDomain } from "./server/observer-failure-domain.js";
import { createObserverRuntimeSupport } from "./server/observer-runtime-support.js";
import { createObserverTaskStorage } from "./server/observer-task-storage.js";
import { createObserverTaskStorageIo } from "./server/observer-task-storage-io.js";
import { createObserverWorkerTools, requireNonEmptyToolContent } from "./server/observer-worker-tools.js";
import { createGenesisWorkerToolBridge } from "./server/genesis-worker-tools.js";
import { createBrainRegistrySync } from "./server/brain-registry-sync.js";
import { createVoiceDomain } from "./server/voice-domain.js";
import { createObserverIotDomain } from "./server/observer-iot-domain.js";
import { registerObserverIotRoutes } from "./server/observer-iot-routes.js";
import { createAgentSkillsService } from "./server/observer-agent-skills-service.js";
import { registerAgentSkillRoutes } from "./server/observer-agent-skill-routes.js";
import { createTaskReshapeDomain } from "./server/task-reshape-domain.js";
import { createObserverHttpHooks } from "./server/observer-http-hooks.js";
import { runCommand, inspectContainer, queryGpuStatus, shouldHideInspectorEntry } from "./server/observer-system-inspect.js";
import { createSessionConversationStore } from "./server/session-conversation-store.js";
import { createObserverWorkspaceFileUtils } from "./server/observer-workspace-file-utils.js";
import { createObserverConfigLoader } from "./server/observer-config-loader.js";
import {
  formatElapsedShort,
  formatEntityRef,
  formatJobCodename,
  formatTaskCodename,
  hashRef,
  hasMeaningfulTextResponse,
  normalizeTaskRecord,
  summarizePayloadText,
  summarizeRunArtifacts
} from "./server/observer-task-format-utils.js";
import { createOllamaRuntimeService } from "./server/ollama-runtime-service.js";
import { createSimpleStateResetService } from "./server/simple-state-reset-service.js";
import { createIntakePlannerService } from "./server/intake-planner-service.js";
import { createObserverGeneralUtils } from "./server/observer-general-utils.js";
import { createObserverRuntimeAccessors } from "./server/observer-runtime-accessors.js";
import { createObserverTaskLifecycleService } from "./server/observer-task-lifecycle-service.js";
import { createPluginToolCatalogService } from "./server/plugin-tool-catalog-service.js";
import {
  buildPublicProfile,
  getActiveProfile,
  getActiveProfileSelection,
  listAvailableProfiles,
  loadActiveProfile,
  saveProfileSelection
} from "genesis-runtime/profile-manager";
import {
  createPluginHookedQueueProcessors,
  createPluginObservedTriageTaskRequest,
  createPluginTaskLifecycleRuntimeService,
  createPromptReviewService
} from "./server/plugin-runtime-services.js";


export async function createNovaCore(host = {}) {
const {
  api,
  appRoot,
  dataRoot,
  publicRoot,
  pluginRuntimeRoot,
  profileSelectionPath,
  defaultsRoot,
  inputRoot,
  outputRoot,
  workspaceRoot,
  port: hostPort,
  adminSecurity = {},
  regressions = {}
} = host;
const __dirname = appRoot;
const require = createRequire(import.meta.url);
const RUNTIME_ROOT = dataRoot;

const {
  compactHookText,
  sanitizeHookToken,
  summarizeHookValue,
  summarizeHookResponsePayload,
  summarizeHookRequestBody,
  requestTrackingMiddleware
} = createObserverHttpHooks({ getPluginManager: () => pluginManager });

// Nova's profile routes; the UI's Profile panel uses them. Registered with the other routes.
function registerProfileRoutes(app) {
app.get("/api/profile", async (_req, res) => {
  res.json({
    ok: true,
    profile: buildPublicProfile(getActiveProfile()),
    profiles: await listAvailableProfiles({ fs, rootDir: __dirname }),
    selection: getActiveProfileSelection(),
    restart: {
      supported: canProcessAutoRestart(),
      required: Boolean(getActiveProfileSelection().pendingProfileId)
    }
  });
});

app.get("/api/profile/options", async (_req, res) => {
  try {
    res.json({
      ok: true,
      profile: buildPublicProfile(getActiveProfile()),
      profiles: await listAvailableProfiles({ fs, rootDir: __dirname }),
      selection: getActiveProfileSelection(),
      restart: {
        supported: canProcessAutoRestart(),
        required: Boolean(getActiveProfileSelection().pendingProfileId)
      },
      envOverride: Boolean(String(process.env.OBSERVER_PROFILE || "").trim())
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: String(error?.message || error || "failed to list profiles") });
  }
});

app.post("/api/profile/select", async (req, res) => {
  const adminValidation = validateUnlockedAdminRequest(req);
  if (!adminValidation.ok) {
    return res.status(adminValidation.status).json({ ok: false, error: adminValidation.error });
  }
  try {
    const profileId = String(req.body?.profileId || "").trim();
    const availableProfiles = await listAvailableProfiles({ fs, rootDir: __dirname });
    if (!availableProfiles.some((profile) => profile.id === profileId)) {
      return res.status(400).json({ ok: false, error: `profile ${profileId || "(empty)"} is not available` });
    }
    const saved = await saveProfileSelection({
      fs,
      preferencePath: PROFILE_SELECTION_PATH,
      profileId
    });
    const restartRequested = req.body?.restart === true;
    const restartSupported = canProcessAutoRestart();
    const response = {
      ok: true,
      message: restartRequested && restartSupported
        ? `Profile ${profileId} saved. Observer will restart so the profile can apply.`
        : `Profile ${profileId} saved. Restart Observer to apply it.`,
      saved,
      profile: buildPublicProfile(getActiveProfile()),
      profiles: availableProfiles,
      selection: getActiveProfileSelection(),
      restart: {
        requested: restartRequested,
        supported: restartSupported,
        scheduled: restartRequested && restartSupported,
        required: true
      },
      envOverride: Boolean(String(process.env.OBSERVER_PROFILE || "").trim())
    };
    if (restartRequested && restartSupported) {
      let restartScheduled = false;
      const scheduleRestart = () => {
        if (restartScheduled) {
          return;
        }
        restartScheduled = true;
        setTimeout(() => {
          try {
            process.kill(process.pid, "SIGTERM");
          } catch (error) {
            console.error("[observer] failed to restart after profile switch:", error?.message || error);
          }
        }, 250);
      };
      res.once("finish", scheduleRestart);
      res.once("close", scheduleRestart);
    }
    return res.json(response);
  } catch (error) {
    return res.status(400).json({ ok: false, error: String(error?.message || error || "failed to save profile") });
  }
});
}

const PORT = Number(hostPort || 3220);
// Admin security belongs to the Genesis host (same implementation Nova had).
const ADMIN_UI_TOKEN = adminSecurity.adminUiToken;
const validateUnlockedAdminRequest = (...args) => adminSecurity.validateUnlockedAdminRequest(...args);
const validateAdminRequest = (...args) => adminSecurity.validateAdminRequest(...args);
const PROFILE_SELECTION_PATH = profileSelectionPath;
const PLUGIN_RUNTIME_ROOT = pluginRuntimeRoot;
const WORKSPACE_ROOT = workspaceRoot;
const OBSERVER_INPUT_HOST_ROOT = inputRoot;
const OBSERVER_OUTPUT_HOST_ROOT = outputRoot;
const OBSERVER_ATTACHMENTS_ROOT = path.join(RUNTIME_ROOT, "observer-attachments");
// The host has loaded the active Genesis profile already.
const ACTIVE_PROFILE = getActiveProfile();
console.log(`[observer] Active profile: ${ACTIVE_PROFILE.id}`);
const OBSERVER_OUTPUT_ROOT = OBSERVER_OUTPUT_HOST_ROOT;
const AGENT_WORKSPACES_ROOT = path.join(RUNTIME_ROOT, "agent-workspaces");
const PROMPT_AGENT_ID = "nova";
const PROMPT_WORKSPACE_ROOT = path.join(AGENT_WORKSPACES_ROOT, PROMPT_AGENT_ID);
const PROMPT_FILES_ROOT = path.join(PROMPT_WORKSPACE_ROOT, "prompt-files");
const PROMPT_PROJECTS_ROOT = path.join(PROMPT_WORKSPACE_ROOT, "projects");
const PROMPT_MEMORY_ROOT = path.join(PROMPT_WORKSPACE_ROOT, "memory");
const PROMPT_MEMORY_DAILY_ROOT = PROMPT_MEMORY_ROOT;
const PROMPT_MEMORY_QUESTIONS_ROOT = path.join(PROMPT_MEMORY_ROOT, "questions");
const PROMPT_MEMORY_PERSONAL_DAILY_ROOT = path.join(PROMPT_MEMORY_ROOT, "personal");
const PROMPT_MEMORY_BRIEFINGS_ROOT = path.join(PROMPT_MEMORY_ROOT, "briefings");
const PROMPT_USER_PATH = path.join(PROMPT_FILES_ROOT, "USER.md");
const PROMPT_MEMORY_CURATED_PATH = path.join(PROMPT_FILES_ROOT, "MEMORY.md");
const PROMPT_PERSONAL_PATH = path.join(PROMPT_FILES_ROOT, "PERSONAL.md");
const PROMPT_MAIL_RULES_PATH = path.join(PROMPT_FILES_ROOT, "MAIL-RULES.md");
const PROMPT_MEMORY_README_PATH = path.join(PROMPT_MEMORY_ROOT, "README.md");
const PROMPT_TODAY_BRIEFING_PATH = path.join(PROMPT_FILES_ROOT, "TODAY.md");
const OBSERVER_TASK_QUEUE_NAME = "task-queue";
const TASK_QUEUE_ROOT = path.join(RUNTIME_ROOT, OBSERVER_TASK_QUEUE_NAME);
const TASK_QUEUE_WORKSPACE_PATH = OBSERVER_TASK_QUEUE_NAME;
const TASK_QUEUE_INBOX = path.join(TASK_QUEUE_ROOT, "inbox");
const TASK_QUEUE_WAITING = TASK_QUEUE_INBOX;
const TASK_QUEUE_IN_PROGRESS = path.join(TASK_QUEUE_ROOT, "in_progress");
const TASK_QUEUE_DONE = path.join(TASK_QUEUE_ROOT, "done");
const TASK_QUEUE_CLOSED = path.join(TASK_QUEUE_ROOT, "closed");
const TASK_PROGRESS_HEARTBEAT_MS = 15000;
const TASK_STALE_IN_PROGRESS_MS = 10 * 60 * 1000;
const TASK_ORPHANED_IN_PROGRESS_MS = 2 * 60 * 1000;
const AGENT_RUN_TIMEOUT_MS = 20 * 60 * 1000;
const INTAKE_PLAN_TIMEOUT_MS = 3 * 60 * 1000;
const HELPER_SCOUT_TIMEOUT_MS = 3 * 60 * 1000;
const HELPER_IDLE_RESERVE_COUNT = 1;
const QUESTION_MAINTENANCE_INTERVAL_MS = 15 * 60 * 1000;
const OLLAMA_TRANSPORT_RETRY_COUNT = 2;
const OLLAMA_TRANSPORT_RETRY_DELAY_MS = 1200;
const OLLAMA_EMPTY_RESPONSE_RETRY_COUNT = 1;
const OLLAMA_ENDPOINT_FAILURE_COOLDOWN_MS = 2 * 60 * 1000;
const OLLAMA_INTAKE_LEASE_WAIT_MS = 3500;
const OLLAMA_SIDECAR_LEASE_WAIT_MS = 2500;
const MODEL_KEEPALIVE = "30m";
const DEFAULT_MODEL_TEMPERATURE = 0.2;
const MAX_MODEL_TEMPERATURE = 0.4;
const MODEL_WARM_INTERVAL_MS = 4 * 60 * 1000;
const RECREATION_IDLE_COOLDOWN_MS = 20 * 60 * 1000;
const RECREATION_ACTIVE_INTERVAL_MS = 4 * 60 * 60 * 1000;
const TASK_RETENTION_MS = 1 * 24 * 60 * 60 * 1000;
const TASK_RETENTION_SWEEP_MS = 6 * 60 * 60 * 1000;
const CLOSED_TASK_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_CLOSED_TASK_FILES = 500;
const VISIBLE_COMPLETED_HISTORY_COUNT = 1;
const VISIBLE_FAILED_HISTORY_COUNT = 1;
const OLLAMA_CONTAINER = "ollama";
const LOCAL_OLLAMA_BASE_URL = "http://127.0.0.1:11434";
// Nova v2 has its own sandbox container and state volume, so it never touches the original
// Nova's (derpy-observer-sandbox / derpy-observer-sandbox-state) on the same machine.
const OBSERVER_TOOL_CONTAINER = String(process.env.NOVA_SANDBOX_CONTAINER || "nova2-sandbox").trim();
const OBSERVER_TOOL_IMAGE = String(process.env.NOVA_SANDBOX_IMAGE || "nova-safe").trim();
const OBSERVER_TOOL_STATE_VOLUME = String(process.env.NOVA_SANDBOX_STATE_VOLUME || "nova2-sandbox-state").trim();
const OBSERVER_TOOL_RUNTIME_USER = "nova";
const OBSERVER_CONTAINER_HOME = "/home/nova";
const OBSERVER_CONTAINER_STATE_ROOT = `${OBSERVER_CONTAINER_HOME}/.observer-sandbox`;
const OBSERVER_CONTAINER_WORKSPACE_ROOT = `${OBSERVER_CONTAINER_STATE_ROOT}/workspace`;
const OBSERVER_CONTAINER_PROJECTS_ROOT = `${OBSERVER_CONTAINER_WORKSPACE_ROOT}/projects`;
const OBSERVER_CONTAINER_INPUT_ROOT = `${OBSERVER_CONTAINER_HOME}/observer-input`;
const OBSERVER_CONTAINER_OUTPUT_ROOT = `${OBSERVER_CONTAINER_HOME}/observer-output`;
const OBSERVER_CONTAINER_ATTACHMENTS_ROOT = `${OBSERVER_CONTAINER_HOME}/observer-attachments`;
const OBSERVER_CONTAINER_SEED_ROOT = `${OBSERVER_CONTAINER_HOME}/.observer-seed`;
const OBSERVER_CONTAINER_SKILLS_ROOT = `${OBSERVER_CONTAINER_WORKSPACE_ROOT}/skills`;
const DEFAULT_LARGE_ITEM_CHUNK_CHARS = 12000;
const MAX_LARGE_ITEM_CHUNK_CHARS = 24000;
const CONFIG_PATH = path.join(RUNTIME_ROOT, "observer.config.json");
const LANGUAGE_CONFIG_PATH = path.join(RUNTIME_ROOT, "observer.language.json");
const LEXICON_CONFIG_PATH = path.join(RUNTIME_ROOT, "observer.lexicon.json");
const OPPORTUNITY_SCAN_STATE_PATH = path.join(RUNTIME_ROOT, "opportunity-scan-state.json");
const MAIL_WATCH_RULES_PATH = path.join(RUNTIME_ROOT, "mail-watch-rules.json");
const QUEUE_MAINTENANCE_LOG_PATH = path.join(RUNTIME_ROOT, "queue-maintenance-log.md");
const DOCUMENT_RULES_PATH = path.join(RUNTIME_ROOT, "document-rules.json");
const MAIL_QUARANTINE_LOG_PATH = path.join(RUNTIME_ROOT, "mail-quarantine-log.json");
const VOICE_PATTERN_STORE_PATH = path.join(RUNTIME_ROOT, "voice-patterns.json");
const FAILURE_TELEMETRY_LOG_PATH = path.join(RUNTIME_ROOT, "failure-telemetry-log.md");
const HELPER_SCOUT_REJECT_HISTORY_PATH = path.join(RUNTIME_ROOT, "helper-scout-reject-history.json");
const TASK_RESHAPE_ISSUES_PATH = path.join(RUNTIME_ROOT, "task-reshape-issues.json");
const TASK_RESHAPE_LOG_PATH = path.join(RUNTIME_ROOT, "task-reshape-log.md");
const TASK_STATE_INDEX_PATH = path.join(RUNTIME_ROOT, "task-state-index.json");
const TASK_EVENT_LOG_PATH = path.join(RUNTIME_ROOT, "task-events.jsonl");
const TASK_EVENT_SEQ_PATH = path.join(RUNTIME_ROOT, "task-event-seq.txt");
const TASK_FLIGHT_RECORDER_ROOT = path.join(RUNTIME_ROOT, "task-flight-recorder");
const REGRESSION_RUN_REPORT_PATH = path.join(RUNTIME_ROOT, "regression-last-run.json");
const SKILL_REGISTRY_PATH = path.join(RUNTIME_ROOT, "skill-registry.json");
const TOOL_REGISTRY_PATH = path.join(RUNTIME_ROOT, "tool-registry.json");
const CAPABILITY_REQUESTS_PATH = path.join(RUNTIME_ROOT, "capability-requests.json");
const WORDPRESS_SITE_REGISTRY_PATH = path.join(RUNTIME_ROOT, "wordpress-sites.json");
const IOT_HA_REGISTRY_PATH = path.join(RUNTIME_ROOT, "iot-ha-instances.json");
const SKILL_STAGING_ROOT = path.join(RUNTIME_ROOT, "skill-staging");
const SKILL_STAGING_SKILLS_DIR = path.join(SKILL_STAGING_ROOT, "skills");
const MAX_TASK_RESHAPE_ATTEMPTS = 3;
const DEFAULT_QDRANT_URL = process.env.QDRANT_URL || "http://127.0.0.1:6333";
const DEFAULT_QDRANT_COLLECTION = process.env.QDRANT_COLLECTION || "observer_chunks";
const INSPECT_ROOTS = {
  runtime: RUNTIME_ROOT,
  workspace: WORKSPACE_ROOT,
  queue: TASK_QUEUE_ROOT,
  output: OBSERVER_OUTPUT_ROOT,
  config: __dirname,
  public: publicRoot
};
const CONTAINER_INSPECT_ROOTS = {
  workspace: OBSERVER_CONTAINER_WORKSPACE_ROOT,
  "sandbox-state": OBSERVER_CONTAINER_STATE_ROOT,
  "sandbox-prompt-files": `${OBSERVER_CONTAINER_WORKSPACE_ROOT}/prompt-files`,
  "sandbox-memory": `${OBSERVER_CONTAINER_WORKSPACE_ROOT}/memory`,
  "sandbox-projects": OBSERVER_CONTAINER_PROJECTS_ROOT,
  "sandbox-skills": OBSERVER_CONTAINER_SKILLS_ROOT,
  input: OBSERVER_CONTAINER_INPUT_ROOT,
  output: OBSERVER_CONTAINER_OUTPUT_ROOT
};
const {
  appendVolumeText: rawAppendVolumeText,
  clearDirectoryContents,
  fileExists: rawFileExists,
  prepareAttachments,
  removeDateStampedMarkdownFiles
} = createObserverWorkspaceFileUtils({
  fs,
  path,
  observerAttachmentsRoot: OBSERVER_ATTACHMENTS_ROOT,
  observerContainerAttachmentsRoot: OBSERVER_CONTAINER_ATTACHMENTS_ROOT,
  promptWorkspaceRoot: PROMPT_WORKSPACE_ROOT,
  agentWorkspacesRoot: AGENT_WORKSPACES_ROOT
});
const {
  escapeRegex,
  normalizeAgentSelfReference,
  normalizeReferenceToken,
  parseEveryToMs,
  replaceMarkdownSectionByHeading,
  resolveToolPath
} = createObserverGeneralUtils({
  getAgentPersonaName: () => getAgentPersonaName(),
  observerContainerInputRoot: OBSERVER_CONTAINER_INPUT_ROOT,
  observerContainerOutputRoot: OBSERVER_CONTAINER_OUTPUT_ROOT,
  observerContainerWorkspaceRoot: OBSERVER_CONTAINER_WORKSPACE_ROOT,
  path
});
let observerConfig = createInitialObserverConfig({ localOllamaBaseUrl: LOCAL_OLLAMA_BASE_URL });

// Brains are kept in the catalog model-provider's registry (lib/server/brain-registry-sync.js);
// observerConfig.brains is Nova's derived view of it.
const brainRegistrySync = createBrainRegistrySync({
  getCapability: (name) => api.getCapability(name),
  getObserverConfig: () => observerConfig,
  setObserverBrains: (brains) => {
    observerConfig = { ...observerConfig, brains };
    invalidateObserverConfigCaches();
  },
  agentBrains: AGENT_BRAINS
});

// Every Nova config save also writes Nova's brains back to the registry.
async function saveObserverConfig(...args) {
  const result = await saveObserverConfigFile(...args);
  await brainRegistrySync.pushFromConfig();
  return result;
}
let observerLanguage = createInitialObserverLanguage();
let observerLexicon = {};
// Secrets are the catalog secrets plugin's; see observer-secrets-service.js.
const observerSecrets = createObserverSecretsService({
  getCapability: (name) => api?.getCapability?.(name),
  fs,
  markerPath: path.join(RUNTIME_ROOT, "secrets-migration.json")
});

// --- SSE clients for log stream ---
const clients = new Set();
const observerEventClients = new Set();
let taskDispatchInFlight = false;
let taskDispatchScheduled = false;
let taskDispatchStartedAt = 0;
let observerCronTickInFlight = false;
let opportunityScanInFlight = false;
let lastInteractiveActivityAt = Date.now();
let mailPollInFlight = false;
const activeTaskControllers = new Map();
const MAX_WAITING_QUESTION_COUNT = 5;
let opportunityScanState = createInitialOpportunityScanState();
const mailState = createInitialMailState();
let mailWatchRulesState = createInitialMailWatchRulesState();
let documentRulesState = createInitialDocumentRulesState();
let voicePatternStore = createInitialVoicePatternStore();
let pluginManager = null;
let pluginToolCatalogService = null;
let memoryTrustDomain = null;

function canProcessAutoRestart() {
  return Boolean(
    String(process.env.pm_id || "").trim()
    || String(process.env.PM2_HOME || "").trim()
    || String(process.env.__daemon || "").trim()
    || String(process.env.FOREVER_ROOT || "").trim()
  );
}

function requirePluginToolCatalogService() {
  if (!pluginToolCatalogService) {
    throw new Error("plugin tool catalog service not initialized");
  }
  return pluginToolCatalogService;
}

function collectPluginToolsSync(...args) {
  return requirePluginToolCatalogService().collectPluginToolsSync(...args);
}

async function refreshPluginToolCatalogCache(...args) {
  return await requirePluginToolCatalogService().refreshPluginToolCatalogCache(...args);
}

async function executePluginIntakeToolCall(...args) {
  return await requirePluginToolCatalogService().executePluginIntakeToolCall(...args);
}

function buildToolCatalog(...args) {
  return requirePluginToolCatalogService().buildToolCatalog(...args);
}

const {
  appendSessionExchange,
  getSessionHistory
} = createSessionConversationStore();

const {
  getMailRuntime,
  getMailRuntimeFn,
  getPluginCapability,
  getProjectConfig,
  getProjectNoChangeMinimumTargets,
  getProjectRolePlaybooks,
  getProjectsRuntime,
  getProjectsRuntimeFn,
  getQueueConfig,
  getRoutingConfig,
  invokeCapability,
  invokeOptionalCapability,
  isPluginEnabled,
  normalizeProjectConfigInput,
  requireMailRuntimeFn,
  requireProjectsRuntimeFn
} = createObserverRuntimeAccessors({
  getObserverConfig: () => observerConfig,
  getPluginManager: () => pluginManager,
  normalizeProjectsConfigForBootstrap
});

let taskLifecycleDomain = null;

function requireTaskLifecycleService() {
  if (!taskLifecycleDomain) {
    throw new Error("task lifecycle service is not initialized");
  }
  return taskLifecycleDomain;
}

async function chooseAutomaticRetryBrainId(...args) { return await requireTaskLifecycleService().chooseAutomaticRetryBrainId(...args); }
async function getWaitingQuestionBacklogCount(...args) { return await requireTaskLifecycleService().getWaitingQuestionBacklogCount(...args); }
function buildWaitingQuestionLimitSummary(...args) { return requireTaskLifecycleService().buildWaitingQuestionLimitSummary(...args); }
async function findTaskById(...args) { return await requireTaskLifecycleService().findTaskById(...args); }
function shouldKeepTaskVisible(...args) { return requireTaskLifecycleService().shouldKeepTaskVisible(...args); }
function isAutoCloseCompletedInternalTask(...args) { return requireTaskLifecycleService().isAutoCloseCompletedInternalTask(...args); }
function isImmediateInternalNoopCompletion(...args) { return requireTaskLifecycleService().isImmediateInternalNoopCompletion(...args); }
function getAutoCloseCompletedInternalTaskReason(...args) { return requireTaskLifecycleService().getAutoCloseCompletedInternalTaskReason(...args); }
async function archiveExpiredCompletedTasks(...args) { return await requireTaskLifecycleService().archiveExpiredCompletedTasks(...args); }
async function runQueueStorageMaintenance(...args) { return await requireTaskLifecycleService().runQueueStorageMaintenance(...args); }
async function closeCompletedInternalPeriodicTasks(...args) { return await requireTaskLifecycleService().closeCompletedInternalPeriodicTasks(...args); }
async function createQueuedTask(...args) { return await requireTaskLifecycleService().createQueuedTask(...args); }
async function abortActiveTask(...args) { return await requireTaskLifecycleService().abortActiveTask(...args); }
async function forceStopTask(...args) { return await requireTaskLifecycleService().forceStopTask(...args); }
async function createWaitingTask(...args) { return await requireTaskLifecycleService().createWaitingTask(...args); }
async function findRecentCronTaskRuns(...args) { return await requireTaskLifecycleService().findRecentCronTaskRuns(...args); }
async function findRecentDuplicateQueuedTask(...args) { return await requireTaskLifecycleService().findRecentDuplicateQueuedTask(...args); }
async function findTaskByOpportunityKey(...args) { return await requireTaskLifecycleService().findTaskByOpportunityKey(...args); }
async function findTaskByMaintenanceKey(...args) { return await requireTaskLifecycleService().findTaskByMaintenanceKey(...args); }
async function closeTaskRecord(...args) { return await requireTaskLifecycleService().closeTaskRecord(...args); }

async function buildIntakeSystemContext() {
  try {
    const { queued = [], inProgress = [] } = await listAllTasks();
    const runningNames = inProgress
      .slice(0, 3)
      .map((task) => String(task.message || "").trim().slice(0, 80))
      .filter(Boolean);
    return {
      queuedCount: queued.length,
      inProgressCount: inProgress.length,
      inProgressNames: runningNames
    };
  } catch {
    return { queuedCount: 0, inProgressCount: 0, inProgressNames: [] };
  }
}

const memoryTrustDomainApi = new Proxy({}, {
  get(_target, property) {
    if (typeof property !== "string") {
      return undefined;
    }
    return (...args) => {
      const runtimeFn = memoryTrustDomain?.[property];
      if (typeof runtimeFn !== "function") {
        throw new Error(`memory trust runtime unavailable: ${String(property || "").trim() || "unknown"}`);
      }
      return runtimeFn(...args);
    };
  }
});

const {
  appendDailyAssistantMemory,
  appendDailyOperationalMemory,
  appendRepairLesson,
  appendSuccessLesson,
  queryRepairLessons,
  appendDailyQuestionLog,
  applyQuestionMaintenanceAnswer,
  assessEmailSourceIdentity,
  backfillRecentMaintenanceMemory,
  buildPromptMemoryGuidanceNote,
  chooseQuestionMaintenanceTarget,
  defaultAppTrustConfig,
  describeSourceTrust,
  ensurePromptWorkspaceScaffolding,
  findMatchingEmailTrustSource,
  findMatchingTrustRecordIndex,
  getAppTrustConfig,
  getSourceTrustPolicy,
  getTrustLevelRank,
  getTrustedEmailSourceRecords,
  hasCombinedTrustRecordData,
  inspectMailCommand,
  isTrustLevelAtLeast,
  mergeTrustNotes,
  mergeTrustRecord,
  normalizeAppTrustConfig,
  normalizeCombinedTrustRecord,
  normalizeEmailTrustSource,
  normalizeSourceIdentityRecord,
  normalizeTrustAliasList,
  normalizeTrustLevel,
  normalizeTrustSignature,
  normalizeVoiceTrustProfile,
  sanitizeTrustRecordForConfig,
  trustLevelLabel,
  trustRecordsToEmailSources,
  trustRecordsToVoiceProfiles,
  upsertTrustRecord
} = memoryTrustDomainApi;

const {
  formatToolResultForModel,
  getToolResultSemantic
} = createObserverOutputSemanticUtils({
  buildSemanticMap,
  formatSemanticForModel
});

const {
  buildQdrantApiKeyHandle,
  buildSecretsCatalog,
  deleteSecretValue,
  getRetrievalConfig,
  getSecretStatus,
  migrateLegacyQdrantApiKey,
  readJsonFileIfExists,
  readTextFileIfExists,
  sanitizeConfigId,
  sanitizeStringList,
  saveObserverConfig: saveObserverConfigFile,
  setSecretValue
} = createObserverConfigSecretsDomain({
  buildMailAgentPasswordHandle: (agentId = "") => observerSecrets.buildMailAgentPasswordHandle(String(agentId || "").trim()),
  buildQdrantApiKeyHandleBase: () => observerSecrets.buildQdrantApiKeyHandle(),
  configPath: CONFIG_PATH,
  defaultQdrantCollection: DEFAULT_QDRANT_COLLECTION,
  defaultQdrantUrl: DEFAULT_QDRANT_URL,
  fs,
  getIotInstances: () => iotDomain.listInstances(),
  getMailAgents: () => getMailAgents(),
  getObserverConfig: () => observerConfig,
  getPluginManager: () => pluginManager,
  hasMailPassword: async (...args) => await hasMailPassword(...args),
  invalidateObserverConfigCaches: (...args) => invalidateObserverConfigCaches(...args),
  observerSecrets,
  processObject: process
});

const {
  annotateNovaSpeechText,
  loadVoicePatternStore,
  saveVoicePatternStore,
  stripNovaEmotionTags
} = createVoiceDomain({
  compactHookText,
  createInitialVoicePatternStore,
  fs,
  getVoicePatternStore: () => voicePatternStore,
  loadObserverConfig: async () => observerConfig,
  normalizeVoiceTrustProfile,
  runHook: async (...args) => await pluginManager.runHook(...args),
  sanitizeHookToken,
  saveObserverConfig,
  setVoicePatternStore: (nextStore) => {
    voicePatternStore = nextStore;
  },
  voicePatternStorePath: VOICE_PATTERN_STORE_PATH,
  writeVolumeText: (...args) => writeVolumeText(...args)
});

const {
  broadcast,
  broadcastObserverEvent,
  setBroadcastSeqFloor,
  defaultAppPropSlots,
  defaultAppReactionPathsByModel,
  defaultAppRoomTextures,
  listPublicAssetChoices,
  normalizePropScale,
  normalizeReactionPathsByModel,
  normalizeStylizationEffectPreset,
  normalizeStylizationFilterPreset,
  scheduleTaskDispatch
} = createObserverRuntimeSupport({
  clients,
  compactHookText,
  fs,
  getObserverConfig: () => observerConfig,
  getPluginManager: () => pluginManager,
  getTaskDispatchScheduled: () => taskDispatchScheduled,
  observerEventClients,
  pathModule: path,
  processQueuedTasksToCapacity: (...args) => processQueuedTasksToCapacity(...args),
  publicRoot,
  recoverStaleTaskDispatchLock: (...args) => recoverStaleTaskDispatchLock(...args),
  sanitizeHookToken,
  setTaskDispatchScheduled: (value) => {
    taskDispatchScheduled = value === true;
  }
});
// The container is the catalog sandbox plugin's (lib/server/observer-sandbox-service.js).
const {
  call: callSandbox,
  ensureObserverToolContainer,
  normalizeDockerComparePath,
  runObserverToolContainerNode,
  syncSandboxConfig
} = createObserverSandboxService({
  getCapability: (name) => api.getCapability(name),
  observerToolContainer: OBSERVER_TOOL_CONTAINER,
  observerToolImage: OBSERVER_TOOL_IMAGE,
  observerToolStateVolume: OBSERVER_TOOL_STATE_VOLUME,
  observerToolRuntimeUser: OBSERVER_TOOL_RUNTIME_USER,
  observerInputHostRoot: OBSERVER_INPUT_HOST_ROOT,
  observerOutputHostRoot: OBSERVER_OUTPUT_HOST_ROOT,
  observerContainerStateRoot: OBSERVER_CONTAINER_STATE_ROOT,
  observerContainerWorkspaceRoot: OBSERVER_CONTAINER_WORKSPACE_ROOT,
  observerContainerInputRoot: OBSERVER_CONTAINER_INPUT_ROOT,
  observerContainerOutputRoot: OBSERVER_CONTAINER_OUTPUT_ROOT,
  observerContainerSkillsRoot: OBSERVER_CONTAINER_SKILLS_ROOT
});
const sandboxStateStore = createSandboxStateStore({
  call: callSandbox,
  fs,
  path,
  promptWorkspaceRoot: PROMPT_WORKSPACE_ROOT,
  observerContainerWorkspaceRoot: OBSERVER_CONTAINER_WORKSPACE_ROOT
});

async function appendVolumeText(filePath, content) {
  return sandboxStateStore.isSandboxStatePath(filePath)
    ? sandboxStateStore.appendText(filePath, content)
    : rawAppendVolumeText(filePath, content);
}

async function fileExists(filePath) {
  return sandboxStateStore.isSandboxStatePath(filePath)
    ? sandboxStateStore.fileExists(filePath)
    : rawFileExists(filePath);
}

const {
  listContainerFiles,
  quotePowerShellString,
  quoteShellPath,
  readContainerFile,
  readContainerFileBuffer,
  runGatewayShell,
  stripAnsi
} = createSandboxIoService({
  call: callSandbox,
  runCommand
});
const {
  archiveWorkspaceProjectsToOutput,
  editContainerTextFile,
  inspectWorkspaceProject,
  importRepositoryProjectToWorkspace,
  listContainerWorkspaceProjects,
  listFilesInContainer,
  moveContainerPath,
  snapshotWorkspaceProjectToOutput,
  moveWorkspaceProjectToOutput,
  runSandboxShell,
  syncWorkspaceProjectToRepositorySource,
  writeContainerTextFile
} = createSandboxWorkspaceService({
  ensureObserverToolContainer,
  observerContainerInputRoot: OBSERVER_CONTAINER_INPUT_ROOT,
  observerContainerOutputRoot: OBSERVER_CONTAINER_OUTPUT_ROOT,
  runObserverToolContainerNode,
  // `sh -lc` in the container, through the catalog sandbox plugin; { code, stdout, stderr }.
  runContainerShell: (command, { timeoutMs } = {}) => callSandbox("sandbox:run-shell", { command, timeoutMs }),
  callWorkspace: async (name, args) => {
    const handler = api.getCapability(name);
    if (typeof handler !== "function") throw new Error(`${name} is unavailable: the catalog workspace plugin is not loaded`);
    return handler(args);
  },
  observerContainerWorkspaceRoot: OBSERVER_CONTAINER_WORKSPACE_ROOT,
  observerContainerProjectsRoot: OBSERVER_CONTAINER_PROJECTS_ROOT,
  quoteShellPath
});
// The engine, records and checkpoints are the catalog workspace plugin's (workspace:txn:*).
const workspaceTransactions = createWorkspaceTransactionService({
  getCapability: (name) => api.getCapability(name),
  resolveToolPath
});
const taskFlightRecorder = createTaskFlightRecorderService({
  compactTaskText,
  emitCoreEvent: (...args) => emitCoreEvent(...args),
  fs,
  listTransactionsForTask: (...args) => workspaceTransactions.listTransactionsForTask(...args),
  pathModule: path,
  readTaskHistory: (...args) => readTaskHistory(...args),
  root: TASK_FLIGHT_RECORDER_ROOT
});

let ollamaRuntime = null;

function requireOllamaRuntime() {
  if (!ollamaRuntime) {
    throw new Error("Ollama runtime is not initialized");
  }
  return ollamaRuntime;
}

async function runOllamaPrompt(...args) {
  return await requireOllamaRuntime().runOllamaPrompt(...args);
}

async function runOllamaJsonGenerate(...args) {
  return await requireOllamaRuntime().runOllamaJsonGenerate(...args);
}

async function runOllamaGenerate(...args) {
  return await requireOllamaRuntime().runOllamaGenerate(...args);
}

function extractJsonObject(...args) {
  return requireOllamaRuntime().extractJsonObject(...args);
}

async function retryJsonEnvelope(...args) {
  return await requireOllamaRuntime().retryJsonEnvelope(...args);
}

async function debugJsonEnvelopeWithPlanner(...args) {
  return await requireOllamaRuntime().debugJsonEnvelopeWithPlanner(...args);
}

async function replanRepeatedToolLoopWithPlanner(...args) {
  return await requireOllamaRuntime().replanRepeatedToolLoopWithPlanner(...args);
}

const {
  buildChunkedTextPayload,
  buildPostToolDecisionInstruction,
  buildTranscriptForPrompt,
  compactToolResultForPrompt,
  formatDateForUser,
  formatDateTimeForUser,
  formatDayKey,
  formatTimeForUser,
  humanJoin,
  normalizeChunkWindowArgs,
  startOfTodayMs,
  summarizeChunkForPrompt,
  summarizeCronTools,
  summarizeToolResultForPrompt
} = createObserverPromptUtils({
  compactTaskText,
  defaultLargeItemChunkChars: DEFAULT_LARGE_ITEM_CHUNK_CHARS,
  maxLargeItemChunkChars: MAX_LARGE_ITEM_CHUNK_CHARS,
  normalizeContainerPathForComparison: (...args) => getProjectsRuntime()?.normalizeContainerPathForComparison?.(...args),
  normalizeToolCallRecord: (...args) => normalizeToolCallRecord(...args)
});

const {
  buildCompletionSummary,
  buildDailyBriefingSummary,
  buildFailureSummary,
  buildGpuStatusSummary,
  buildHostSystemStatusSummary,
  buildInboxSummary,
  buildMailStatusSummary,
  buildOutputStatusSummary,
  buildQueueStatusSummary,
  buildRecentActivitySummary,
  buildRunningProcessesSummary,
  buildScheduledJobsSummary,
  buildWeatherSummary,
  ensureUniqueOutputPath,
  extractFileReferenceCandidates,
  extractQuotedSegments,
  isDirectReadFileRequest,
  isPathWithinAllowedRoots,
  normalizeContainerMountPathCandidate,
  normalizeWindowsPathCandidate,
  normalizeWorkspaceRelativePathCandidate,
  outputNameCandidateFromSource,
  readPromptMemoryContext,
  resolveSourcePathFromContainerPath,
  writePromptMemoryFile
} = createObserverNativeSupport({
  OBSERVER_ATTACHMENTS_ROOT,
  OBSERVER_CONTAINER_ATTACHMENTS_ROOT,
  OBSERVER_CONTAINER_OUTPUT_ROOT,
  OBSERVER_CONTAINER_WORKSPACE_ROOT,
  OBSERVER_OUTPUT_ROOT,
  PROMPT_MEMORY_CURATED_PATH,
  PROMPT_PERSONAL_PATH,
  PROMPT_TODAY_BRIEFING_PATH,
  PROMPT_USER_PATH,
  RUNTIME_ROOT,
  WORKSPACE_ROOT,
  appendVolumeText: (...args) => appendVolumeText(...args),
  buildMailStatus: (...args) => buildMailStatus(...args),
  compactTaskText,
  ensureObserverOutputDir: (...args) => ensureObserverOutputDir(...args),
  fileExists: (...args) => fileExists(...args),
  formatDateTimeForUser,
  formatJobCodename,
  formatTimeForUser,
  fs: sandboxStateStore.fs,
  getActiveMailAgent: (...args) => getActiveMailAgent(...args),
  getMailState: () => mailState,
  getMailWatchRulesState: () => mailWatchRulesState,
  getObserverConfig: () => observerConfig,
  humanJoin,
  listAllTasks: (...args) => listAllTasks(...args),
  listCronRunEvents: (...args) => listCronRunEvents(...args),
  listObserverOutputFiles: (...args) => listObserverOutputFiles(...args),
  os,
  path,
  queryGpuStatus,
  readVolumeFile: (...args) => readVolumeFile(...args),
  resolveObserverOutputPath: (...args) => resolveObserverOutputPath(...args),
  runCommand,
  startOfTodayMs,
  summarizeCronTools,
  weatherConfig: {
    get apiKey() { return process.env.OPEN_WEATHER_API_KEY || ""; },
    get location() { return process.env.WEATHER_LOCATION || observerConfig?.weather?.location || ""; }
  },
  writeVolumeText: (...args) => writeVolumeText(...args)
});

const {
  collectTrackedWorkspaceTargets,
  extractContainerPathCandidates,
  isContainerWorkspacePath,
  listTrackedWorkspaceFiles,
  resolveObserverOutputPath
} = createObserverWorkspaceTracking({
  OBSERVER_CONTAINER_WORKSPACE_ROOT,
  OBSERVER_OUTPUT_ROOT,
  fs,
  isPathWithinAllowedRoots,
  normalizeContainerMountPathCandidate,
  normalizeContainerPathForComparison: (...args) => getProjectsRuntime()?.normalizeContainerPathForComparison?.(...args),
  path,
  resolveSourcePathFromContainerPath,
  runObserverToolContainerNode
});

const {
  basenameForRepairTarget,
  buildInspectionToolCallForTarget,
  buildJsonRepairCandidates,
  buildLocalGroundedTaskLoopRepair,
  buildLocalInspectionLoopRepairResult,
  buildLocalLoopRepairResult,
  buildLocalRepeatedToolLoopRepair,
  buildToolCall,
  collectBalancedJsonCandidates,
  extractBalancedJsonObject,
  extractBalancedJsonObjects,
  extractInspectionTargetKey,
  extractQuotedPathMentions,
  inferGroundedFileTaskPathHints,
  normalizeLocalRepairTarget,
  normalizeTaskDirectivePath,
  normalizeToolCallRecord,
  normalizeToolName,
  parseFirstJsonCandidateFromList,
  parseLooseToolCallArguments,
  parseRepeatedToolCallSignature,
  parseToolCallArgs,
  repairInvalidJsonEscapes,
  repairLikelyJson,
  repairLikelyMissingToolCallArgumentsObject,
  repairUnexpectedJsonClosers,
  repairUnterminatedArgumentsStrings,
  tryParseJsonCandidate
} = createToolLoopRepairHelpers({
  compactTaskText,
  extractJsonObject,
  extractProjectCycleImplementationRoots: (...args) => getProjectsRuntime()?.extractProjectCycleImplementationRoots?.(...args),
  extractTaskDirectiveValue: (...args) => getProjectsRuntime()?.extractTaskDirectiveValue?.(...args),
  isPlanningDocumentPath: (...args) => getProjectsRuntime()?.isPlanningDocumentPath?.(...args),
  normalizeContainerMountPathCandidate,
  normalizeContainerPathForComparison: (...args) => getProjectsRuntime()?.normalizeContainerPathForComparison?.(...args),
  normalizeWindowsPathCandidate,
  normalizeWorkspaceRelativePathCandidate,
  path
});

const {
  buildToolLoopStepDiagnostics,
  buildToolLoopStopMessage,
  buildToolLoopSummaryText,
  buildToolSemanticFailureMessage,
  createToolLoopDiagnostics,
  diffFileSnapshots,
  isSemanticallySuccessfulToolResult,
  recordToolLoopStepDiagnostics
} = createToolLoopDiagnosticsHelpers({
  compactTaskText,
  normalizeToolName
});

ollamaRuntime = createOllamaRuntimeService({
  agentRunTimeoutMs: AGENT_RUN_TIMEOUT_MS,
  repairPlanTimeoutMs: INTAKE_PLAN_TIMEOUT_MS,
  buildJsonRepairCandidates,
  buildLocalGroundedTaskLoopRepair,
  buildLocalRepeatedToolLoopRepair,
  buildTranscriptForPrompt,
  choosePlannerRepairBrain: (...args) => choosePlannerRepairBrain(...args),
  clearOllamaEndpointTransportFailure: (...args) => clearOllamaEndpointTransportFailure(...args),
  collectBalancedJsonCandidates,
  defaultModelTemperature: DEFAULT_MODEL_TEMPERATURE,
  findBrainByIdExact: (...args) => findBrainByIdExact(...args),
  formatOllamaTransportError: (...args) => formatOllamaTransportError(...args),
  getBrain: (...args) => getBrain(...args),
  getBrainQueueLane: (...args) => getBrainQueueLane(...args),
  getProjectsRuntime,
  getRoutingConfig,
  isCpuQueueLane: (...args) => isCpuQueueLane(...args),
  isRetriableOllamaTransportError: (...args) => isRetriableOllamaTransportError(...args),
  localOllamaBaseUrl: LOCAL_OLLAMA_BASE_URL,
  markOllamaEndpointTransportFailure: (...args) => markOllamaEndpointTransportFailure(...args),
  maxModelTemperature: MAX_MODEL_TEMPERATURE,
  modelKeepAlive: MODEL_KEEPALIVE,
  normalizeOllamaBaseUrl: (...args) => normalizeOllamaBaseUrl(...args),
  normalizeWorkerDecisionEnvelope: (...args) => normalizeWorkerDecisionEnvelope(...args),
  ollamaEmptyResponseRetryCount: OLLAMA_EMPTY_RESPONSE_RETRY_COUNT,
  ollamaSidecarLeaseWaitMs: OLLAMA_SIDECAR_LEASE_WAIT_MS,
  ollamaTransportRetryCount: OLLAMA_TRANSPORT_RETRY_COUNT,
  ollamaTransportRetryDelayMs: OLLAMA_TRANSPORT_RETRY_DELAY_MS,
  parseFirstJsonCandidateFromList,
  stripAnsi,
  waitMs: (...args) => waitMs(...args),
  workerDecisionJsonSchema: WORKER_DECISION_JSON_SCHEMA
});

function noteInteractiveActivity() {
  lastInteractiveActivityAt = Date.now();
}

const {
  buildBrainActivitySnapshot,
  buildBrainConfigPayload,
  chooseDedicatedHelperScoutBrain,
  chooseHealthyRemoteTriageBrain,
  chooseHelperScoutBrains,
  chooseIdleWorkerBrainForSpecialty,
  chooseIdleWorkerBrainForSpecialtyExcluding,
  chooseIdleWorkerBrainForTransportFailover,
  chooseIntakePlanningBrain,
  choosePlannerRepairBrain,
  clearOllamaEndpointTransportFailure,
  cosineSimilarity,
  countIdleBackgroundWorkerBrains,
  countIdleHelperBrains,
  findBrainByIdExact,
  formatOllamaTransportError,
  getAgentPersonaName,
  getBrain,
  getBrainQueueLane,
  getConfiguredBrainEndpoints,
  getEnabledBrainIds,
  getHelperAnalysisForRequest,
  getIdleBackgroundExecutionCapacity,
  getOllamaEndpointHealth,
  getOllamaEndpointTransportCooldown,
  getProviderEndpointHealth,
  getQueueLaneLoadSnapshot,
  getTotalBackgroundExecutionCapacity,
  inspectOllamaEndpoint,
  inspectProviderEndpoint,
  invalidateObserverConfigCaches,
  isCpuQueueLane,
  isRemoteParallelDispatchEnabled,
  isRetriableOllamaTransportError,
  listAvailableBrains,
  listHealthyRoutingHelpers,
  listIdleHelperBrains,
  listOllamaModels,
  markOllamaEndpointTransportFailure,
  normalizeOllamaBaseUrl,
  normalizeProviderBaseUrl,
  normalizeProviderId,
  runOllamaEmbed,
  serializeBrainEndpointConfig,
  serializeBuiltInBrainConfig,
  serializeCustomBrainConfig,
  startHelperAnalysisForRequest,
  waitMs,
  warmRuntimeBrains
} = createObserverBrainConfigDomain({
  agentBrains: AGENT_BRAINS,
  attachHelperAnalysisToRelatedTasks: (...args) => attachHelperAnalysisToRelatedTasks(...args),
  broadcast,
  compactTaskText,
  extractJsonObject,
  getObserverConfig: () => observerConfig,
  getQueueConfig,
  getRoutingConfig,
  isCapabilityCheckRequest,
  listAllTasks: (...args) => listAllTasks(...args),
  localOllamaBaseUrl: LOCAL_OLLAMA_BASE_URL,
  modelKeepAlive: MODEL_KEEPALIVE,
  normalizeAgentSelfReference,
  ollamaContainer: OLLAMA_CONTAINER,
  runCommand,
  runOllamaGenerate,
  runOllamaJsonGenerate,
  sanitizeConfigId,
  helperIdleReserveCount: HELPER_IDLE_RESERVE_COUNT
});

const mailDomainContext = {
  observerSecrets,
  assessEmailSourceIdentity,
  inspectMailCommand,
  buildMailAgentPasswordHandle: (agentId = "") => observerSecrets.buildMailAgentPasswordHandle(String(agentId || "").trim()),
  getObserverConfig: () => observerConfig,
  process,
  fs,
  writeVolumeText: (...args) => writeVolumeText(...args),
  MAIL_WATCH_RULES_PATH,
  MAIL_QUARANTINE_LOG_PATH,
  DOCUMENT_RULES_PATH,
  PROMPT_MAIL_RULES_PATH,
  parseEveryToMs,
  compactTaskText,
  formatDateTimeForUser,
  formatTaskCodename,
  hashRef,
  listAllTasks: (...args) => listAllTasks(...args),
  createWaitingTask,
  createQueuedTask,
  noteInteractiveActivity,
  normalizeSourceIdentityRecord,
  describeSourceTrust,
  findRecentDuplicateQueuedTask,
  buildFailureInvestigationTaskMessage: (...args) => getProjectsRuntime()?.buildFailureInvestigationTaskMessage?.(...args),
  closeTaskRecord,
  normalizeTrustLevel,
  getAppTrustConfig,
  getDocumentRulesState: () => documentRulesState,
  setDocumentRulesState: (next) => {
    documentRulesState = next;
  },
  getMailWatchRulesState: () => mailWatchRulesState,
  setMailWatchRulesState: (next) => {
    mailWatchRulesState = next;
  },
  getMailState: () => mailState,
  setMailPollInFlight: (next) => {
    mailPollInFlight = next === true;
  },
  getMailPollInFlight: () => mailPollInFlight,
  simpleParser,
  broadcastObserverEvent,
  broadcast,
  runMailWatchRulesNow: (...args) => runMailWatchRulesNow(...args),
  nodemailer,
  escapeRegex
};

const mailRuntimeBridge = new Proxy({}, {
  get(_target, property) {
    if (typeof property !== "string") {
      return undefined;
    }
    return (...args) => {
      const fn = getMailRuntimeFn(property);
      return typeof fn === "function" ? fn(...args) : undefined;
    };
  }
});

const {
  migrateLegacyMailPassword,
  resolveMailPassword,
  hasMailPassword,
  resolveMailAuth,
  normalizeMailWatchRuleAction,
  extractEmailDomain,
  normalizeMailWatchRuleMatch,
  hasMailWatchRuleMatch,
  describeMailWatchRuleMatch,
  isExplicitMailWatchActionRule,
  buildMailWatchActionRuleFromMessage,
  parseMailWatchRuleAnswerIntent,
  loadMailWatchRulesState,
  saveMailWatchRulesState,
  loadDocumentRulesState,
  saveDocumentRulesState,
  getMailAgents,
  hasMailCredentials,
  looksLikeEmailAddress,
  getActiveMailAgent,
  buildMailStatus,
  resolveMailWatchNotifyEmail,
  forwardMailToUser,
  sendUnsureMailDigest,
  getMailWatchRule,
  findMailWatchWaitingTask,
  buildMailWatchSingleQuestion,
  handleMailWatchWaitingAnswer,
  reconcileMailWatchWaitingQuestions,
  upsertMailWatchRule,
  resolveMailCommandSourceIdentity,
  buildMailCommandRecord,
  refreshRecentMailTrustForSource,
  classifyMailMessage,
  determineMailCommandAction,
  handleIncomingMailCommand,
  loadMailQuarantineLog,
  saveMailQuarantineLog,
  fetchRecentMessagesForAgent,
  pollActiveMailbox,
  sendAgentMail,
  moveAgentMail,
  toolSendMail,
  toolMoveMail,
  parseDirectMailRequest,
  parseStandingMailWatchRequest,
  isDefinitelyGoodMail,
  isDefinitelyBadMail,
  summarizeMailForUser,
  findRecentMailMatch,
  resolveSpecialUseMailbox,
  parseMailWatchAnswerAction,
} = mailRuntimeBridge;

const {
  loadObserverConfig,
  loadObserverLanguage,
  loadObserverLexicon,
  loadOpportunityScanState,
  saveOpportunityScanState
} = createObserverConfigLoader({
  configPath: CONFIG_PATH,
  defaultQdrantCollection: DEFAULT_QDRANT_COLLECTION,
  defaultQdrantUrl: DEFAULT_QDRANT_URL,
  defaultAppPropSlots,
  defaultAppRoomTextures,
  fs,
  getObserverConfig: () => observerConfig,
  getObserverLanguage: () => observerLanguage,
  getObserverLexicon: () => observerLexicon,
  getOpportunityScanState: () => opportunityScanState,
  getProjectConfig,
  languageConfigPath: LANGUAGE_CONFIG_PATH,
  lexiconConfigPath: LEXICON_CONFIG_PATH,
  localOllamaBaseUrl: LOCAL_OLLAMA_BASE_URL,
  migrateLegacyMailPassword,
  migrateLegacyQdrantApiKey,
  normalizeAppTrustConfig,
  normalizeOllamaBaseUrl,
  normalizeProjectConfigInput,
  normalizePropScale,
  normalizeReactionPathsByModel,
  normalizeStylizationEffectPreset,
  normalizeStylizationFilterPreset,
  opportunityScanStatePath: OPPORTUNITY_SCAN_STATE_PATH,
  saveObserverConfig,
  setObserverConfig: (next) => {
    observerConfig = next;
  },
  setObserverLanguage: (next) => {
    observerLanguage = next;
  },
  setObserverLexicon: (next) => {
    observerLexicon = next;
  },
  setOpportunityScanState: (next) => {
    opportunityScanState = next;
  },
  writeVolumeText: (...args) => writeVolumeText(...args)
});

const {
  deriveTaskIndexPathDetails,
  ensureObserverOutputDir,
  ensureTaskQueueDirs,
  extractTaskIdFromQueuePath,
  findIndexedTaskById,
  listVolumeFiles: rawListVolumeFiles,
  readCoreEventSeq,
  readTaskHistory,
  readTaskRecordAtPath,
  readTaskStateIndex,
  readVolumeFile: rawReadVolumeFile,
  recordTaskBreadcrumb,
  recordCoreEvent,
  resolveQueueWorkspacePath,
  writeVolumeText: rawWriteVolumeText
} = createObserverTaskStorageIo({
  appendVolumeText,
  compactTaskText,
  fileExists,
  fs,
  observerOutputRoot: OBSERVER_OUTPUT_ROOT,
  pathModule: path,
  shouldHideInspectorEntry,
  taskEventLogPath: TASK_EVENT_LOG_PATH,
  taskPathForStatus: (...args) => taskPathForStatus(...args),
  taskQueueClosed: TASK_QUEUE_CLOSED,
  taskQueueDone: TASK_QUEUE_DONE,
  taskQueueInbox: TASK_QUEUE_INBOX,
  taskQueueInProgress: TASK_QUEUE_IN_PROGRESS,
  taskQueueRoot: TASK_QUEUE_ROOT,
  taskQueueWorkspacePath: TASK_QUEUE_WORKSPACE_PATH,
  taskEventSeqPath: TASK_EVENT_SEQ_PATH,
  taskStateIndexPath: TASK_STATE_INDEX_PATH,
  workspaceTaskPath: (...args) => workspaceTaskPath(...args)
});
setBroadcastSeqFloor(await readCoreEventSeq());

async function listVolumeFiles(rootPath) {
  if (sandboxStateStore.isSandboxStatePath(rootPath)) {
    const entries = [];
    async function walk(currentPath, depth = 0) {
      let stat;
      try {
        stat = await sandboxStateStore.stat(currentPath);
      } catch {
        return;
      }
      const entryName = path.basename(String(currentPath || ""));
      if (depth > 0 && shouldHideInspectorEntry(entryName)) {
        return;
      }
      entries.push({
        type: stat.isDirectory() ? "dir" : "file",
        path: currentPath,
        name: entryName
      });
      if (!stat.isDirectory() || depth >= 3) {
        return;
      }
      const children = await sandboxStateStore.readdir(currentPath).catch(() => []);
      for (const child of children.sort()) {
        await walk(path.join(currentPath, child), depth + 1);
      }
    }
    await walk(rootPath);
    return entries;
  }
  return rawListVolumeFiles(rootPath);
}

async function readVolumeFile(filePath) {
  return sandboxStateStore.isSandboxStatePath(filePath)
    ? sandboxStateStore.readText(filePath)
    : rawReadVolumeFile(filePath);
}

async function writeVolumeText(filePath, content) {
  return sandboxStateStore.isSandboxStatePath(filePath)
    ? sandboxStateStore.writeText(filePath, content)
    : rawWriteVolumeText(filePath, content);
}

async function emitCoreEvent(event = {}) {
  const recorded = await recordCoreEvent(event);
  broadcastObserverEvent({ ...event, logEventSeq: Number(recorded?.eventSeq || 0) });
  return recorded;
}

const {
  resetSandboxContainerWorkspaceToSimpleProjectState,
  resetToSimpleProjectState
} = createSimpleStateResetService({
  clearDirectoryContents,
  ensureObserverOutputDir,
  ensureObserverToolContainer,
  fs,
  observerContainerWorkspaceRoot: OBSERVER_CONTAINER_WORKSPACE_ROOT,
  observerInputHostRoot: OBSERVER_INPUT_HOST_ROOT,
  observerOutputHostRoot: OBSERVER_OUTPUT_HOST_ROOT,
  path,
  runObserverToolContainerNode,
  simpleStateDirectiveFileName: SIMPLE_STATE_DIRECTIVE_FILE_NAME,
  simpleStateDirectiveText: SIMPLE_STATE_DIRECTIVE_TEXT,
  simpleStateProjectName: SIMPLE_STATE_PROJECT_NAME,
  simpleStateTodayText: SIMPLE_STATE_TODAY_TEXT
});

async function ensureVolumeFile(filePath, content) {
  if (await fileExists(filePath)) {
    return;
  }
  await writeVolumeText(filePath, content);
}

const looksLikeLowSignalPlannerTaskMessage = createLooksLikeLowSignalPlannerTaskMessage({
  normalizeSummaryComparisonText
});

async function ensureSkillStagingDirs() {
  await fs.mkdir(SKILL_STAGING_SKILLS_DIR, { recursive: true });
}

const {
  approveInstalledSkill,
  buildInstalledSkillsGuidanceNote,
  containerSkillExists,
  inspectSkillLibrarySkill,
  installSkillIntoWorkspace,
  listInstalledSkills,
  revokeInstalledSkillApproval,
  searchSkillLibrary
} = createSkillLibraryService({
  ensureObserverToolContainer,
  runObserverToolContainerNode,
  readVolumeFile,
  writeVolumeText,
  readContainerFile,
  listContainerFiles,
  observerContainerWorkspaceRoot: OBSERVER_CONTAINER_WORKSPACE_ROOT,
  observerContainerSkillsRoot: OBSERVER_CONTAINER_SKILLS_ROOT,
  skillRegistryPath: SKILL_REGISTRY_PATH
});
const agentSkillsService = createAgentSkillsService({ brainsConfig: observerConfig.brains });
const {
  buildToolConfigPayload,
  ensureAutonomousToolApproved,
  recordSkillInstallationRequest,
  recordToolAdditionRequest,
  updateToolConfig
} = createToolConfigService({
  buildToolCatalog,
  compactTaskText,
  getActiveProfile,
  normalizeToolName,
  sanitizeSkillSlug,
  readVolumeFile,
  writeVolumeText,
  toolRegistryPath: TOOL_REGISTRY_PATH,
  capabilityRequestsPath: CAPABILITY_REQUESTS_PATH,
  listInstalledSkills,
  containerSkillExists,
  approveInstalledSkill,
  revokeInstalledSkillApproval
});
const {
  attachHelperAnalysisToRelatedTasks,
  buildFailureReshapeMessage,
  buildRetryTaskMeta,
  canReshapeTask,
  getTaskReshapeAttemptCount,
  getTaskRootId,
  listTaskReshapeIssues,
  markTaskCriticalFailure,
  recordTaskReshapeReview,
  resetTaskReshapeIssueState
} = createTaskReshapeDomain({
  broadcastObserverEvent,
  buildCapabilityMismatchRetryMessage: (...args) => buildCapabilityMismatchRetryMessage(...args),
  classifyFailureText: (...args) => classifyFailureText(...args),
  compactTaskText,
  findTaskById: (...args) => findTaskById(...args),
  fs,
  getProjectsRuntime,
  hashRef,
  listAllTasks: (...args) => listAllTasks(...args),
  materializeTaskRecord: (...args) => materializeTaskRecord(...args),
  maxTaskReshapeAttempts: MAX_TASK_RESHAPE_ATTEMPTS,
  pathModule: path,
  taskPathForStatus: (...args) => taskPathForStatus(...args),
  taskReshapeIssuesPath: TASK_RESHAPE_ISSUES_PATH,
  taskReshapeLogPath: TASK_RESHAPE_LOG_PATH,
  workspaceTaskPath: (...args) => workspaceTaskPath(...args),
  writeTask: (...args) => writeTask(...args),
  writeVolumeText: (...args) => writeVolumeText(...args)
});
const runInternalRegressionCase = createInternalRegressionRunner({
  createSkillLibraryService,
  createToolConfigService,
  buildRegressionFailure,
  classifyFailureText: (...args) => classifyFailureText(...args),
  extractJsonObject,
  normalizeWorkerDecisionEnvelope: (...args) => normalizeWorkerDecisionEnvelope(...args),
  parseToolCallArgs,
  buildRetryTaskMeta,
  normalizeProjectConfigInput,
  buildCapabilityMismatchRetryMessage: (...args) => buildCapabilityMismatchRetryMessage(...args),
  buildProjectCycleCompletionPolicy: (...args) => getProjectsRuntime()?.buildProjectCycleCompletionPolicy?.(...args),
  isCapabilityMismatchFailure: (...args) => isCapabilityMismatchFailure(...args),
  chooseAutomaticRetryBrainId,
  extractTaskDirectiveValue: (...args) => getProjectsRuntime()?.extractTaskDirectiveValue?.(...args),
  evaluateProjectCycleCompletionState: (...args) => getProjectsRuntime()?.evaluateProjectCycleCompletionState?.(...args),
  objectiveRequiresConcreteImprovement: (...args) => getProjectsRuntime()?.objectiveRequiresConcreteImprovement?.(...args),
  buildToolLoopStepDiagnostics,
  buildToolLoopStopMessage,
  ensureClawhubCommandSucceeded,
  searchSkillLibrary,
  inspectSkillLibrarySkill,
  installSkillIntoWorkspace,
  listInstalledSkills,
  buildProjectPipelineCollection: (...args) => getProjectsRuntime()?.buildProjectPipelineCollection?.(...args),
  chooseProjectCycleRecoveryBrain: (...args) => getProjectsRuntime()?.chooseProjectCycleRecoveryBrain?.(...args),
  chooseEscalationRetryBrainId: (...args) => getProjectsRuntime()?.chooseEscalationRetryBrainId?.(...args),
  buildEscalationCloseRecommendation: (...args) => getProjectsRuntime()?.buildEscalationCloseRecommendation?.(...args),
  buildProjectCycleFollowUpMessage: (...args) => getProjectsRuntime()?.buildProjectCycleFollowUpMessage?.(...args),
  inferProjectCycleSpecialty: (...args) => getProjectsRuntime()?.inferProjectCycleSpecialty?.(...args),
  buildProjectDirectiveContent: (...args) => getProjectsRuntime()?.buildProjectDirectiveContent?.(...args),
  buildProjectRoleTaskBoardContent: (...args) => getProjectsRuntime()?.buildProjectRoleTaskBoardContent?.(...args),
  parseProjectDirectiveState: (...args) => getProjectsRuntime()?.parseProjectDirectiveState?.(...args),
  parseProjectTodoState: (...args) => getProjectsRuntime()?.parseProjectTodoState?.(...args),
  buildProjectTodoContent: (...args) => getProjectsRuntime()?.buildProjectTodoContent?.(...args),
  buildProjectWorkPackages: (...args) => getProjectsRuntime()?.buildProjectWorkPackages?.(...args),
  getProjectWorkAttemptCooldownMs: (...args) => getProjectsRuntime()?.getProjectWorkAttemptCooldownMs?.(...args),
  countFailedProjectWorkAttempts: (...args) => getProjectsRuntime()?.countFailedProjectWorkAttempts?.(...args),
  chooseProjectWorkTargets: (...args) => getProjectsRuntime()?.chooseProjectWorkTargets?.(...args),
  normalizeSummaryComparisonText,
  looksLikePlaceholderTaskMessage: (...args) => looksLikePlaceholderTaskMessage(...args),
  isConcreteImplementationInspectionTarget: (...args) => getProjectsRuntime()?.isConcreteImplementationInspectionTarget?.(...args),
  isEchoedToolResultEnvelope: (...args) => isEchoedToolResultEnvelope(...args),
  collectTrackedWorkspaceTargets,
  shouldBypassWorkerPreflight: (...args) => shouldBypassWorkerPreflight(...args),
  buildPostToolDecisionInstruction,
  buildWorkerSpecialtyPromptLines: (...args) => buildWorkerSpecialtyPromptLines(...args),
  buildQueuedTaskExecutionPrompt: (...args) => buildQueuedTaskExecutionPrompt(...args),
  buildTranscriptForPrompt,
  replanRepeatedToolLoopWithPlanner,
  normalizeToolCallRecord,
  normalizeToolName,
  normalizeContainerPathForComparison: (...args) => getProjectsRuntime()?.normalizeContainerPathForComparison?.(...args),
  extractInspectionTargetKey,
  parseToolCallArgs,
  resolveToolPath,
  requireNonEmptyToolContent,
  runPluginInternalRegressionCase: async (testCase = {}) => {
    if (!pluginManager || typeof pluginManager.runInternalRegressionCase !== "function") {
      return null;
    }
    return await pluginManager.runInternalRegressionCase(testCase, {
      buildRegressionFailure,
      classifyMailMessage,
      determineMailCommandAction,
      getObserverConfig: () => observerConfig,
      setObserverConfig: (nextConfig) => {
        observerConfig = nextConfig;
      }
    });
  },
  getObserverConfig: () => observerConfig,
  setObserverConfig: (nextConfig) => {
    observerConfig = nextConfig;
  }
});
const {
  getActiveLocalWorkerTasks,
  runIntakeRegressionCase,
  runPlannerRegressionCase,
  runWorkerRegressionCase
} = createRegressionCaseRunners({
  buildRegressionFailure,
  looksLikeLowSignalPlannerTaskMessage,
  normalizeSummaryComparisonText,
  looksLikeLowSignalCompletionSummary,
  tryBuildObserverNativeResponse: (...args) => tryBuildObserverNativeResponse(...args),
  planIntakeWithBrain,
  createQueuedTask,
  processNextQueuedTask,
  findTaskById,
  waitMs,
  listAllTasks: (...args) => listAllTasks(...args),
  getWorkerQueueLane: () => getBrainQueueLane(AGENT_BRAINS[1] || { queueLane: "" }),
  fileExists,
  outputRoot: OBSERVER_OUTPUT_ROOT
});
const {
  getActiveRegressionRun,
  getLatestRegressionRunReport,
  listRegressionSuites,
  loadLatestRegressionRunReport,
  runRegressionSuites
} = createRegressionOrchestrator({
  buildRegressionSuiteDefinitions,
  seedRegressionFixtures,
  removeSeededRegressionFixtures,
  listPluginRegressionSuites: ({ outputRoot } = {}) => {
    if (!pluginManager || typeof pluginManager.listRegressionSuites !== "function") {
      return [];
    }
    return pluginManager.listRegressionSuites({ outputRoot });
  },
  isPluginEnabled: (pluginId = "") => Boolean(pluginManager?.isPluginEnabled?.(pluginId)),
  outputRoot: OBSERVER_OUTPUT_ROOT,
  containerOutputRoot: OBSERVER_CONTAINER_OUTPUT_ROOT,
  readLatestReport: async () => JSON.parse(await fs.readFile(REGRESSION_RUN_REPORT_PATH, "utf8")),
  writeLatestReport: async (report) => {
    await writeVolumeText(REGRESSION_RUN_REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  },
  getActiveLocalWorkerTasks,
  runIntakeRegressionCase,
  runPlannerRegressionCase,
  runWorkerRegressionCase,
  runInternalRegressionCase,
  buildRegressionFailure
});

const {
  isCanonicalInProgressTaskRun,
  isTodoBackedWaitingTask,
  listAllTasks,
  listTasksByFolder,
  materializeTaskRecord,
  persistTaskTransition,
  recoverConflictingInProgressLaneTasks,
  recoverStaleInProgressTasks,
  recoverStaleTaskDispatchLock,
  removeTaskRecord,
  taskPathForStatus,
  workspaceTaskPath,
  writeTask,
  writeTaskRecord
} = createObserverTaskStorage({
  broadcast,
  broadcastObserverEvent,
  compactTaskText,
  deriveTaskIndexPathDetails,
  ensureTaskQueueDirs,
  fileExists,
  formatElapsedShort,
  fs,
  getBrain,
  getBrainQueueLane,
  getTaskDispatchInFlight: () => taskDispatchInFlight,
  getTaskDispatchStartedAt: () => taskDispatchStartedAt,
  listVolumeFiles,
  normalizeTaskRecord,
  pathModule: path,
  readVolumeFile,
  recordTaskBreadcrumb,
  setTaskDispatchInFlight: (value) => {
    taskDispatchInFlight = value;
  },
  setTaskDispatchStartedAt: (value) => {
    taskDispatchStartedAt = value;
  },
  taskOrphanedInProgressMs: TASK_ORPHANED_IN_PROGRESS_MS,
  taskQueueClosed: TASK_QUEUE_CLOSED,
  taskQueueDone: TASK_QUEUE_DONE,
  taskQueueInbox: TASK_QUEUE_INBOX,
  taskQueueInProgress: TASK_QUEUE_IN_PROGRESS,
  taskQueueWaiting: TASK_QUEUE_WAITING,
  taskStaleInProgressMs: TASK_STALE_IN_PROGRESS_MS,
  writeVolumeText
});

const {
  buildQueuedTaskExecutionPrompt
} = createObserverQueuedTaskPrompting({
  buildProjectQueuedTaskExecutionPrompt: (...args) => getProjectsRuntime()?.buildProjectQueuedTaskExecutionPrompt?.(...args),
  OBSERVER_CONTAINER_OUTPUT_ROOT,
  extractTaskDirectiveValue: (...args) => getProjectsRuntime()?.extractTaskDirectiveValue?.(...args),
  inferTaskCapabilityProfile: (...args) => inferTaskCapabilityProfile(...args),
  isProjectCycleMessage: (...args) => getProjectsRuntime()?.isProjectCycleMessage?.(...args),
  isProjectCycleTask: (...args) => getProjectsRuntime()?.isProjectCycleTask?.(...args),
  inferTaskSpecialty: (...args) => inferTaskSpecialty(...args),
  summarizeTaskCapabilities: (...args) => summarizeTaskCapabilities(...args),
  runPluginHook: async (hookName, payload) => {
    if (pluginManager && typeof pluginManager.runHook === "function") {
      return pluginManager.runHook(hookName, payload);
    }
    return payload;
  }
});

taskLifecycleDomain = createObserverTaskLifecycleService({
  activeTaskControllers,
  appendFailureTelemetryEntry: (...args) => appendFailureTelemetryEntry(...args),
  appendQueueMaintenanceReport: (...args) => appendQueueMaintenanceReport(...args),
  broadcast,
  broadcastObserverEvent,
  chooseCreativeHandoffBrain: (...args) => chooseCreativeHandoffBrain(...args),
  chooseIdleWorkerBrainForSpecialtyExcluding: (...args) => chooseIdleWorkerBrainForSpecialtyExcluding(...args),
  chooseIdleWorkerBrainForTransportFailover: (...args) => chooseIdleWorkerBrainForTransportFailover(...args),
  classifyFailureText: (...args) => classifyFailureText(...args),
  closedTaskRetentionMs: CLOSED_TASK_RETENTION_MS,
  compactHookText,
  compactTaskText,
  ensureTaskQueueDirs,
  extractTaskIdFromQueuePath,
  fileExists,
  findIndexedTaskById,
  formatTaskCodename,
  fs,
  getBrain,
  getBrainQueueLane,
  getObserverConfig: () => observerConfig,
  getProjectsRuntime,
  inferTaskSpecialty: (...args) => inferTaskSpecialty(...args),
  listAllTasks,
  listTasksByFolder,
  listVolumeFiles,
  maxClosedTaskFiles: MAX_CLOSED_TASK_FILES,
  normalizeTaskRecord,
  observerTaskQueueName: OBSERVER_TASK_QUEUE_NAME,
  prepareAttachments,
  readTaskStateIndex,
  readVolumeFile,
  recordTaskBreadcrumb,
  persistTaskTransition,
  runPluginHook: async (hookName, payload) => {
    if (pluginManager && typeof pluginManager.runHook === "function") {
      return pluginManager.runHook(hookName, payload);
    }
    return payload;
  },
  scheduleTaskDispatch,
  selectSpecialistBrainRoute: (...args) => selectSpecialistBrainRoute(...args),
  taskPathForStatus,
  taskQueueClosed: TASK_QUEUE_CLOSED,
  taskQueueDone: TASK_QUEUE_DONE,
  taskQueueInbox: TASK_QUEUE_INBOX,
  taskQueueInProgress: TASK_QUEUE_IN_PROGRESS,
  taskQueueWaiting: TASK_QUEUE_WAITING,
  taskStateIndexPath: TASK_STATE_INDEX_PATH,
  visibleCompletedHistoryCount: VISIBLE_COMPLETED_HISTORY_COUNT,
  visibleFailedHistoryCount: VISIBLE_FAILED_HISTORY_COUNT,
  workspaceTaskPath,
  writeTask,
  writeTaskRecord,
  writeVolumeText
});

const {
  buildDocumentIndexSnapshot,
  buildDocumentOverviewSummary,
  buildDocumentSearchSummary,
  buildVisionImagesFromAttachments,
  ensureInitialDocumentIntelligence,
  extractDocumentSearchQuery,
  isDocumentSearchRequest,
  isGeneratedObserverArtifactPath,
  isImageMimeType,
  isObserverOutputDocumentPath,
  normalizeDocumentContent,
  retrievalDomain,
  syncRetrievalConfig,
  toolReadDocument,
  writeDailyDocumentBriefing
} = createObserverDocumentDomain({
  // The engine is the catalog retrieval plugin (lib/server/observer-document-domain.js).
  buildChunkedTextPayload,
  ensurePromptWorkspaceScaffolding,
  formatDayKey,
  getCapability: (name) => api.getCapability(name),
  getDocumentRulesState: () => documentRulesState,
  getRetrievalConfig,
  observerAttachmentsRoot: OBSERVER_ATTACHMENTS_ROOT,
  observerOutputRoot: OBSERVER_OUTPUT_ROOT,
  pathModule: path,
  promptMemoryBriefingsRoot: PROMPT_MEMORY_BRIEFINGS_ROOT,
  promptTodayBriefingPath: PROMPT_TODAY_BRIEFING_PATH,
  readContainerFileBuffer,
  resolveToolPath,
  workspaceRoot: WORKSPACE_ROOT,
  writeVolumeText
});
const iotDomain = createObserverIotDomain({
  fs,
  path,
  registryPath: IOT_HA_REGISTRY_PATH,
  getSecret: (...args) => observerSecrets.getSecret(...args),
  hasSecret: (...args) => observerSecrets.hasSecret(...args),
  setSecret: (...args) => observerSecrets.setSecret(...args),
  deleteSecret: (...args) => observerSecrets.deleteSecret(...args),
  // Lazy — pluginManager is assigned after iotDomain is created
  getRunHook: () => pluginManager?.runHook?.bind(pluginManager) ?? null
});

const {
  executeWorkerToolCall,
  WORKER_TOOLS
} = createObserverWorkerTools({
  PROMPT_MEMORY_PERSONAL_DAILY_ROOT,
  OBSERVER_CONTAINER_INPUT_ROOT,
  TASK_QUEUE_IN_PROGRESS,
  PDFDocument,
  StandardFonts,
  appendVolumeText,
  compactTaskText,
  editContainerTextFile,
  ensureAutonomousToolApproved,
  ensureVolumeFile,
  formatDayKey,
  fs,
  getPluginManager: () => pluginManager,
  inspectSkillLibrarySkill,
  listFilesInContainer,
  listInstalledSkills,
  moveContainerPath,
  normalizeToolCallRecord,
  normalizeToolName,
  parseToolCallArgs,
  path,
  readContainerFileBuffer,
  readVolumeFile,
  recordSkillInstallationRequest,
  recordToolAdditionRequest,
  resolveToolPath,
  rgb,
  runObserverToolContainerNode,
  runSandboxShell,
  searchSkillLibrary,
  buildDocumentSearchSummary,
  buildInboxSummary,
  buildMailStatusSummary,
  searchAgentSkills: (query) => agentSkillsService.searchSkills(query),
  runAgentSkill: (skillId, input, brainId) => agentSkillsService.runSkill(skillId, input, brainId),
  workspaceTransactions,
  iotDomain,
  toolMoveMail,
  toolReadDocument,
  toolSendMail,
  writeContainerTextFile,
  writeVolumeText
});

const INTAKE_TOOLS = OBSERVER_INTAKE_TOOLS;

pluginToolCatalogService = createPluginToolCatalogService({
  buildObserverToolCatalog,
  getActiveProfile,
  getPluginManager: () => pluginManager,
  getWorkerTools: () => WORKER_TOOLS,
  intakeTools: INTAKE_TOOLS
});

const {
  answerWaitingTask,
  buildTodoTextFromWaitingQuestion,
  shouldRouteWaitingTaskToTodo
} = createObserverWaitingTaskHandling({
  assessEmailSourceIdentity,
  broadcastObserverEvent,
  buildMailCommandRecord,
  closeTaskRecord,
  compactTaskText,
  describeSourceTrust,
  findTaskById,
  getAppTrustConfig,
  getMailState: () => mailState,
  getObserverConfig: () => observerConfig,
  handleIncomingMailCommand,
  handleMailWatchWaitingAnswer,
  normalizeAppTrustConfig,
  normalizeCombinedTrustRecord,
  normalizeSourceIdentityRecord,
  normalizeTrustLevel,
  persistTaskTransition,
  refreshRecentMailTrustForSource,
  resolveMailCommandSourceIdentity,
  sanitizeTrustRecordForConfig,
  saveObserverConfig,
  scheduleTaskDispatch,
  setObserverConfig: (nextConfig) => {
    observerConfig = nextConfig;
  },
  trustLevelLabel,
  upsertTrustRecord
});

const {
  appendFailureTelemetryEntry,
  appendQueueMaintenanceReport,
  buildCapabilityMismatchRetryMessage,
  classifyFailureText,
  extractProjectCycleObjectiveText,
  isCapabilityMismatchFailure,
  isProjectCyclePlanningObjective,
  isTransportFailoverFailure
} = createObserverFailureDomain({
  appendDailyOperationalMemory,
  compactTaskText,
  failureTelemetryLogPath: FAILURE_TELEMETRY_LOG_PATH,
  fs,
  getProjectNoChangeMinimumTargets,
  getProjectsRuntime,
  looksLikePlaceholderTaskMessage: (...args) => looksLikePlaceholderTaskMessage(...args),
  pathModule: path,
  queueMaintenanceLogPath: QUEUE_MAINTENANCE_LOG_PATH
});
// Services nova-autonomy's jobs use (plugins/nova-autonomy/lib/autonomy-core.js), served through
// the "nova:autonomy:host" capability. Built on request, once every service is defined.
function buildAutonomyHost() {
  return {
    compactTaskText,
    fs,
    hashRef,
    listAllTasks,
    observerInputHostRoot: OBSERVER_INPUT_HOST_ROOT,
    getOpportunityScanState: () => opportunityScanState,
    pathModule: path,
    visibleCompletedHistoryCount: VISIBLE_COMPLETED_HISTORY_COUNT,
    visibleFailedHistoryCount: VISIBLE_FAILED_HISTORY_COUNT,
    HELPER_SCOUT_TIMEOUT_MS,
    MAX_WAITING_QUESTION_COUNT,
    MODEL_KEEPALIVE,
    helperScoutRejectHistoryPath: HELPER_SCOUT_REJECT_HISTORY_PATH,
    appendDailyQuestionLog,
    applyQuestionMaintenanceAnswer,
    buildDocumentIndexSnapshot,
    buildWaitingQuestionLimitSummary,
    chooseIdleWorkerBrainForSpecialty,
    chooseQuestionMaintenanceBrain,
    chooseQuestionMaintenanceTarget,
    createQueuedTask,
    ensurePromptWorkspaceScaffolding,
    extractJsonObject,
    findRecentCronTaskRuns,
    findTaskByMaintenanceKey,
    findTaskByOpportunityKey,
    getAgentPersonaName,
    getBrain,
    getObserverConfig: () => observerConfig,
    getProjectRolePlaybooks,
    getWaitingQuestionBacklogCount,
    isCpuQueueLane,
    isGeneratedObserverArtifactPath,
    isObserverOutputDocumentPath,
    inferProjectCycleSpecialty: (...args) => getProjectsRuntime()?.inferProjectCycleSpecialty?.(...args),
    listContainerWorkspaceProjects,
    readVolumeFile,
    runOllamaJsonGenerate,
    searchChunks: (...args) => retrievalDomain.searchChunks(...args),
    writeVolumeText,
    AGENT_BRAINS,
    TASK_QUEUE_CLOSED,
    TASK_QUEUE_DONE,
    TASK_QUEUE_INBOX,
    TASK_QUEUE_IN_PROGRESS,
    MAX_TASK_RESHAPE_ATTEMPTS,
    appendDailyAssistantMemory,
    appendQueueMaintenanceReport,
    archiveExpiredCompletedTasks,
    buildFailureInvestigationTaskMessage: (...args) => getProjectsRuntime()?.buildFailureInvestigationTaskMessage?.(...args),
    buildRetryTaskMeta,
    canReshapeTask,
    chooseHelperScoutBrains,
    classifyFailureText,
    closeCompletedInternalPeriodicTasks,
    closeTaskRecord,
    countIdleBackgroundWorkerBrains,
    countIdleHelperBrains,
    fillWorkspaceProjectsFromRepositories: async (...args) => await getProjectsRuntime()?.fillWorkspaceProjectsFromRepositories?.(...args) ?? [],
    findTaskById,
    getIdleBackgroundExecutionCapacity,
    getLastInteractiveActivityAt: () => lastInteractiveActivityAt,
    getProjectConfig,
    getTaskReshapeAttemptCount,
    getTotalBackgroundExecutionCapacity,
    inferTaskSpecialty: (...args) => inferTaskSpecialty(...args),
    isRemoteParallelDispatchEnabled,
    listTasksByFolder,
    markTaskCriticalFailure,
    planTaskMaintenanceActions: (...args) => getProjectsRuntime()?.planTaskMaintenanceActions?.(...args),
    processWorkspaceProjectForOpportunityScan: (...args) => getProjectsRuntime()?.processWorkspaceProjectForOpportunityScan?.(...args),
    recordTaskReshapeReview,
    saveOpportunityScanState,
    writeDailyDocumentBriefing,
    QUESTION_MAINTENANCE_INTERVAL_MS,
    TASK_QUEUE_WAITING,
    buildMailWatchSingleQuestion,
    createWaitingTask,
    findMailWatchWaitingTask,
    forwardMailToUser,
    getActiveMailAgent,
    getMailState: () => mailState,
    getMailWatchRule,
    getMailWatchRulesState: () => mailWatchRulesState,
    isDefinitelyBadMail,
    isDefinitelyGoodMail,
    moveAgentMail,
    resolveMailWatchNotifyEmail,
    sendUnsureMailDigest,
    upsertMailWatchRule,
    RECREATION_IDLE_COOLDOWN_MS,
    RECREATION_ACTIVE_INTERVAL_MS,
    executeObserverRun: (...args) => executeObserverRun(...args),
    formatDayKey,
    formatDateTimeForUser,
    observerContainerWorkspaceRoot: OBSERVER_CONTAINER_WORKSPACE_ROOT,
    path,
    promptMemoryPersonalDailyRoot: PROMPT_MEMORY_PERSONAL_DAILY_ROOT
  };
}

// Nova's periodic jobs (opportunity scan, helper scouts, question maintenance, recreation, mail
// watch) live in the nova-autonomy plugin. It takes buildAutonomyHost() through the
// "nova:autonomy:host" capability and attaches its jobs with "nova:autonomy:attach"; until then
// (or without the plugin) the schedulers do nothing and an internal job of that kind fails.
let autonomy = null;
function attachAutonomy(jobs = null) {
  autonomy = jobs && typeof jobs === "object" ? jobs : null;
}

// Nova's persona and trust policy are the nova-identity plugin's ("nova:identity:host" /
// "nova:identity:attach"); memory-trust-domain.js forwards trust decisions to it.
let identity = null;
function attachIdentity(next = null) {
  identity = next && typeof next === "object" ? next : null;
}
function buildIdentityHost() {
  return {
    getObserverConfig: () => observerConfig,
    setObserverConfig: (next) => {
      observerConfig = next;
      invalidateObserverConfigCaches();
    },
    saveObserverConfig: () => saveObserverConfig(),
    getVoicePatternStore: () => voicePatternStore,
    hashRef,
    compactTaskText
  };
}
function autonomyJob(name) {
  return async (...args) => {
    const job = autonomy?.[name];
    if (typeof job !== "function") throw new Error(`${name} needs the nova-autonomy plugin`);
    return job(...args);
  };
}
function autonomyScheduler(name, fallback = null) {
  return async (...args) => {
    const job = autonomy?.[name];
    return typeof job === "function" ? job(...args) : fallback;
  };
}
const executeHelperScoutJob = autonomyJob("executeHelperScoutJob");
const executeMailWatchJob = autonomyJob("executeMailWatchJob");
const executeOpportunityScanJob = autonomyJob("executeOpportunityScanJob");
const executeQuestionMaintenanceJob = autonomyJob("executeQuestionMaintenanceJob");
const executeRecreationJob = autonomyJob("executeRecreationJob");
const ensureOpportunityScanJob = autonomyScheduler("ensureOpportunityScanJob");
const ensureQuestionMaintenanceJob = autonomyScheduler("ensureQuestionMaintenanceJob");
const ensureRecreationJob = autonomyScheduler("ensureRecreationJob");
const findActiveProjectCycleTask = autonomyScheduler("findActiveProjectCycleTask");
const runMailWatchRulesNow = autonomyJob("runMailWatchRulesNow");

const {
  chooseQuestionMaintenanceBrain,
  extractConcreteTaskFileTargets,
  maybeRewritePromptWithIdleBrain,
  runIntakeWithOptionalRewrite,
  runWorkerTaskPreflight,
  shouldBypassWorkerPreflight
} = createObserverIntakePreflight({
  MODEL_KEEPALIVE,
  compactTaskText,
  extractFileReferenceCandidates,
  extractJsonObject,
  getBrain,
  isCpuQueueLane,
  listHealthyRoutingHelpers,
  listIdleHelperBrains,
  looksLikePlaceholderTaskMessage: (...args) => looksLikePlaceholderTaskMessage(...args),
  normalizeContainerMountPathCandidate,
  normalizeUserRequest: (...args) => normalizeUserRequest(...args),
  normalizeWindowsPathCandidate,
  normalizeWorkspaceRelativePathCandidate,
  planIntakeWithBrain: async (opts = {}) => {
    const history = getSessionHistory(opts?.sessionId);
    const sysCtx = await buildIntakeSystemContext();
    return planIntakeWithBrain({ ...opts, recentExchanges: history, systemContext: sysCtx });
  },
  getSessionHistory,
  looksLikeFollowUpMessage,
  runOllamaJsonGenerate,
  tryBuildObserverNativeResponse: (...args) => tryBuildObserverNativeResponse(...args)
});




const {
  executeEscalationReviewJob
} = createObserverEscalationReview({
  MAX_TASK_RESHAPE_ATTEMPTS,
  MODEL_KEEPALIVE,
  buildConcreteReviewReason: (...args) => getProjectsRuntime()?.buildConcreteReviewReason?.(...args),
  buildEscalationCloseRecommendation: (...args) => getProjectsRuntime()?.buildEscalationCloseRecommendation?.(...args),
  buildEscalationSplitProjectWorkKey: (...args) => getProjectsRuntime()?.buildEscalationSplitProjectWorkKey?.(...args),
  buildProjectCycleFollowUpMessage: (...args) => getProjectsRuntime()?.buildProjectCycleFollowUpMessage?.(...args),
  buildRetryTaskMeta,
  canReshapeTask,
  chooseEscalationRetryBrainId: (...args) => getProjectsRuntime()?.chooseEscalationRetryBrainId?.(...args),
  choosePlannerRepairBrain,
  compactTaskText,
  createQueuedTask,
  extractJsonObject,
  findTaskById,
  getBrain,
  getRoutingConfig,
  getTaskReshapeAttemptCount,
  listAvailableBrains,
  markTaskCriticalFailure,
  recordTaskReshapeReview,
  runOllamaJsonGenerate,
  appendRepairLesson
});


async function tickObserverCronQueue() {
  if (observerCronTickInFlight) {
    return;
  }
  observerCronTickInFlight = true;
  try {
    await pluginManager.runHook("runtime:tick:cron", {
      at: Date.now(),
      source: "cron_queue"
    });
    await processNextQueuedTask();
  } finally {
    observerCronTickInFlight = false;
  }
}

async function listTaskEvents({ sinceTs = 0, limit = 20 } = {}) {
  const { queued, inProgress, done, failed } = await listAllTasks();
  return [...queued, ...inProgress, ...done, ...failed]
    .filter((task) => Number(task.updatedAt || task.createdAt || 0) > Number(sinceTs || 0))
    .sort((a, b) => Number(a.updatedAt || a.createdAt || 0) - Number(b.updatedAt || b.createdAt || 0))
    .slice(-Math.max(1, Math.min(Number(limit || 20), 100)));
}

function getNextEscalationBrainId() {
  return null;
}

const {
  buildCompletionReviewSummary,
  buildTaskCapabilityPromptLines,
  canBrainHandleSpecialty,
  chooseCreativeHandoffBrain,
  chooseLessLoadedEquivalentWorker,
  executeCreativeHandoffPass,
  inferTaskCapabilityProfile,
  inferTaskSpecialty,
  isCreativeOnlyBrain,
  isVisionOnlyBrain,
  looksLikePlaceholderTaskMessage,
  normalizeUserRequest,
  preferHigherReliabilityProjectCycleWorker,
  readUserProfileSummary,
  renderCreativeHandoffPacket,
  scoreBrainForSpecialty,
  selectSpecialistBrainRoute,
  selectToolsForTask,
  summarizeTaskCapabilities,
  triageTaskRequest: observerTriageTaskRequest
} = createObserverTaskExecutionSupport({
  MODEL_KEEPALIVE,
  PROMPT_USER_PATH,
  chooseHealthyRemoteTriageBrain,
  chooseIntakePlanningBrain,
  compactTaskText,
  extractContainerPathCandidates,
  extractJsonObject,
  fs,
  getAgentPersonaName,
  getBrain,
  getBrainQueueLane,
  getOllamaEndpointHealth,
  getProviderEndpointHealth,
  getQueueLaneLoadSnapshot,
  getRoutingConfig,
  isImageMimeType,
  isPathWithinAllowedRoots,
  listAvailableBrains,
  looksLikeCapabilityRefusalCompletionSummary,
  looksLikeLowSignalCompletionSummary,
  normalizeAgentSelfReference,
  path,
  readVolumeFile,
  resolveSourcePathFromContainerPath,
  runOllamaGenerate,
  runOllamaJsonGenerate,
  summarizePayloadText
});

let intakePlannerService = null;

async function planIntakeWithBrain(...args) {
  if (!intakePlannerService) {
    throw new Error("intake planner service is not initialized");
  }
  return await intakePlannerService.planIntakeWithBrain(...args);
}

function isTodoNativeRequest(message = "") {
  return Boolean(
    extractTodoAddRequest(message)
    || extractTodoCompleteRequest(message)
    || extractTodoRemoveRequest(message)
    || isTodoSummaryRequest(message)
  );
}

function isObserverNativeRequest(message = "") {
  return isActivitySummaryRequest(message)
    || isQueueStatusRequest(message)
    || isTimeRequest(message)
    || isDateRequest(message)
    || isMailStatusRequest(message)
    || isInboxSummaryRequest(message)
    || isOutputStatusRequest(message)
    || isCompletionSummaryRequest(message)
    || isFailureSummaryRequest(message)
    || isDocumentOverviewRequest(message)
    || isDailyBriefingRequest(message)
    || isCalendarSummaryRequest(message)
    || isFinanceSummaryRequest(message)
    || isProjectStatusRequest(message)
    || isScheduledJobsRequest(message)
    || isSystemStatusRequest(message)
    || isTodoNativeRequest(message);
}

memoryTrustDomain = createMemoryTrustDomain({
  // Prompt memory is the catalog memory plugin (sandbox storage); see memory-trust-domain.js.
  compactTaskText,
  ensureVolumeFile,
  formatDayKey,
  fs: sandboxStateStore.fs,
  getCapability: (name) => api.getCapability(name),
  getIdentity: () => identity,
  getObserverConfig: () => observerConfig,
  getVoicePatternStore: () => voicePatternStore,
  hashRef,
  observerContainerWorkspaceRoot: OBSERVER_CONTAINER_WORKSPACE_ROOT,
  observerContainerProjectsRoot: OBSERVER_CONTAINER_PROJECTS_ROOT,
  path,
  promptProjectsRoot: PROMPT_PROJECTS_ROOT,
  promptFilesRoot: PROMPT_FILES_ROOT,
  promptMemoryBriefingsRoot: PROMPT_MEMORY_BRIEFINGS_ROOT,
  promptMemoryCuratedPath: PROMPT_MEMORY_CURATED_PATH,
  promptMemoryDailyRoot: PROMPT_MEMORY_DAILY_ROOT,
  promptMailRulesPath: PROMPT_MAIL_RULES_PATH,
  promptMemoryPersonalDailyRoot: PROMPT_MEMORY_PERSONAL_DAILY_ROOT,
  promptMemoryQuestionsRoot: PROMPT_MEMORY_QUESTIONS_ROOT,
  promptMemoryReadmePath: PROMPT_MEMORY_README_PATH,
  promptPersonalPath: PROMPT_PERSONAL_PATH,
  promptTodayBriefingPath: PROMPT_TODAY_BRIEFING_PATH,
  promptUserPath: PROMPT_USER_PATH,
  queueMaintenanceLogPath: QUEUE_MAINTENANCE_LOG_PATH,
  saveDocumentRulesState,
  searchChunks: (...args) => retrievalDomain.searchChunks(...args)
});

const { executeIntakeToolCall } = createObserverIntakeToolExecutor({
  buildCompletionSummary,
  buildDailyBriefingSummary,
  buildDocumentOverviewSummary,
  buildDocumentSearchSummary,
  buildFailureSummary,
  buildInboxSummary,
  buildMailStatusSummary,
  buildOutputStatusSummary,
  buildQueueStatusSummary,
  buildRecentActivitySummary,
  buildScheduledJobsSummary,
  buildSystemStatusSummary: async () => {
    const lines = [];
    const plugins = typeof pluginManager?.listPlugins === "function" ? pluginManager.listPlugins() : [];
    const enabled = plugins.filter((p) => p?.enabled === true);
    const disabled = plugins.filter((p) => p?.enabled !== true);
    lines.push(
      enabled.length
        ? `System running. ${enabled.length} plugin${enabled.length === 1 ? "" : "s"} active${disabled.length ? `, ${disabled.length} disabled` : ""}.`
        : "System running. No plugins currently enabled."
    );
    if (enabled.length) {
      lines.push("Active plugins: " + enabled.map((p) => p.name || p.id).join(", ") + ".");
    }
    if (disabled.length) {
      lines.push("Disabled plugins: " + disabled.map((p) => p.name || p.id).join(", ") + ".");
    }
    return lines;
  },
  ensureAutonomousToolApproved,
  executePluginIntakeToolCall,
  formatDateForUser,
  formatDateTimeForUser,
  formatTimeForUser,
  inspectSkillLibrarySkill,
  listInstalledSkills,
  normalizeToolCallRecord,
  normalizeToolName,
  parseToolCallArgs,
  readPromptMemoryContext,
  recordSkillInstallationRequest,
  recordToolAdditionRequest,
  searchSkillLibrary,
  toolMoveMail,
  toolSendMail,
  writePromptMemoryFile,
  buildHostSystemStatusSummary,
  buildGpuStatusSummary,
  buildRunningProcessesSummary,
  buildWeatherSummary
});

intakePlannerService = createIntakePlannerService({
  buildIntakeSystemPrompt: (...args) => buildIntakeSystemPrompt(...args),
  buildPostToolDecisionInstruction,
  buildTranscriptForPrompt,
  compactHookText,
  executeIntakeToolCall,
  extractJsonObject,
  getBrain: async () => await chooseIntakePlanningBrain() || await getBrain("intake"),
  intakeLeaseWaitMs: OLLAMA_INTAKE_LEASE_WAIT_MS,
  intakeMessageExplicitlyRequestsScheduling,
  intakePlanTimeoutMs: INTAKE_PLAN_TIMEOUT_MS,
  isLightweightPlannerReplyRequest,
  looksLikeLowSignalPlannerTaskMessage,
  modelKeepAlive: MODEL_KEEPALIVE,
  normalizeAgentSelfReference,
  normalizeIntakeReplyText,
  normalizeToolCallRecord,
  parseToolCallArgs,
  pluginManagerProvider: () => pluginManager,
  runOllamaJsonGenerate,
  shapePlannerTaskMessage
});

const {
  extractTodoAddRequest,
  extractTodoCompleteRequest,
  extractTodoRemoveRequest,
  isTodoSummaryRequest,
  tryBuildObserverNativeResponse,
  tryHandleCopyToOutputRequest,
  tryHandleDirectMailRequest,
  tryHandleReadFileRequest,
  tryHandleSkillLibraryRequest,
  tryHandleStandingMailWatchRequest,
  tryHandleTodoRequest
} = createObserverNativeResponseHelpers({
  PROMPT_USER_PATH,
  addTodoItem: async (payload = {}) => await invokeCapability("todo.addItem", payload),
  broadcast,
  buildCalendarSummary: async (options = {}) => {
    const lines = await invokeOptionalCapability("calendar.buildSummary", ["Calendar plugin is unavailable."], options);
    return Array.isArray(lines) ? lines.map((entry) => String(entry || "").trim()).filter(Boolean) : [];
  },
  buildChunkedTextPayload,
  buildCompletionSummary,
  buildDailyBriefingSummary,
  buildDocumentOverviewSummary,
  buildDocumentSearchSummary,
  buildFailureSummary,
  buildFinanceSummary: async () => {
    const finance = await invokeOptionalCapability("finance.listEntries", null);
    if (!finance || typeof finance !== "object") {
      return ["Finance plugin is unavailable or no entries recorded yet."];
    }
    const { entries = [], summary = {}, financialYears = [] } = finance;
    const lines = [];
    const totalCount = Number(summary.trackedCount || entries.length || 0);
    if (!totalCount) {
      lines.push("No finance entries have been recorded yet.");
      return lines;
    }
    const income = Number(summary.totals?.income || 0).toFixed(2);
    const expense = Number(summary.totals?.expense || 0).toFixed(2);
    const net = Number(summary.totals?.net || 0).toFixed(2);
    const currency = entries[0]?.currency || "AUD";
    lines.push(`I have ${totalCount} finance entr${totalCount === 1 ? "y" : "ies"} tracked. Net: ${currency} ${net} (income ${currency} ${income}, expenses ${currency} ${expense}).`);
    if (financialYears.length) {
      const currentFY = financialYears.find((fy) => fy.isCurrent) || financialYears[0];
      if (currentFY) {
        lines.push(`Current financial year (${currentFY.label}): ${currentFY.entryCount} entr${currentFY.entryCount === 1 ? "y" : "ies"}, net ${currency} ${Number(currentFY.totals?.net || 0).toFixed(2)}.`);
      }
    }
    const unpaid = entries.filter((entry) => entry.status === "unpaid" && entry.type === "expense");
    if (unpaid.length) {
      lines.push(`Unpaid expenses: ${unpaid.length}`);
      for (const entry of unpaid.slice(0, 4)) {
        lines.push(`- ${entry.title}${entry.amountDisplay ? `: ${entry.amountDisplay}` : ""}`);
      }
    }
    const categoryMap = summary.categoryCounts || {};
    const topCategories = Object.entries(categoryMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([cat, count]) => `${cat}: ${count}`);
    if (topCategories.length) {
      lines.push(`Top categories: ${topCategories.join(", ")}.`);
    }
    return lines;
  },
  buildInboxSummary,
  buildMailStatusSummary,
  buildOutputStatusSummary,
  buildProjectStatusSummary: async ({ message = "" } = {}) => {
    const runtime = getProjectsRuntime();
    if (!runtime || typeof runtime.listProjectPipelines !== "function") {
      return ["Projects plugin is unavailable."];
    }
    const compactProjectLine = (value = "", maxLength = 180) => {
      const normalized = String(value || "").trim().replace(/\s+/g, " ");
      if (!normalized) {
        return "";
      }
      return normalized.length > maxLength ? `${normalized.slice(0, Math.max(1, maxLength - 3)).trimEnd()}...` : normalized;
    };
    const normalizeProjectSearchText = (value = "") => String(value || "")
      .toLowerCase()
      .replace(/%20/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const projectMatchesMessage = (panel = {}, rawMessage = "") => {
      const needle = normalizeProjectSearchText(rawMessage);
      if (!needle) {
        return false;
      }
      const aliases = [
        panel.name,
        panel.sourceName,
        panel.key,
        ...(Array.isArray(panel.aliases) ? panel.aliases : [])
      ].map(normalizeProjectSearchText).filter(Boolean);
      return aliases.some((alias) => alias && (needle.includes(alias) || alias.includes(needle)));
    };
    const formatProjectPanelStatus = (panel = {}) => {
      const name = String(panel.name || panel.sourceName || "Unknown project").trim();
      const assessment = panel.assessment && typeof panel.assessment === "object" ? panel.assessment : {};
      const checklist = panel.checklist && typeof panel.checklist === "object" ? panel.checklist : {};
      const todo = checklist.todo && typeof checklist.todo === "object" ? checklist.todo : {};
      const roles = checklist.roles && typeof checklist.roles === "object" ? checklist.roles : {};
      const activeRoles = Array.isArray(panel.activeRoles) ? panel.activeRoles : [];
      const roleReports = Array.isArray(panel.roleReports) ? panel.roleReports : [];
      const lines = [`${name}: ${String(assessment.phaseLabel || "Unknown phase").trim()} phase${assessment.workstreamLabel ? ` on a ${assessment.workstreamLabel} track` : ""}.`];
      if (assessment.currentPriority) {
        lines.push(`Priority: ${compactProjectLine(assessment.currentPriority, 220)}`);
      }
      const openTodos = Array.isArray(todo.unchecked) ? todo.unchecked : [];
      const doneTodos = Array.isArray(todo.checked) ? todo.checked : [];
      lines.push(`TODOs: ${Number(todo.uncheckedCount || openTodos.length || 0)} open, ${Number(todo.checkedCount || doneTodos.length || 0)} done.`);
      for (const item of openTodos.slice(0, 6)) {
        lines.push(`- [ ] ${compactProjectLine(item, 180)}`);
      }
      const visibleActiveRoles = activeRoles.slice(0, 6).map((entry) => {
        const roleName = String(entry?.name || entry || "").trim();
        const reason = String(entry?.reason || "").trim();
        return roleName ? `${roleName}${reason ? `: ${compactProjectLine(reason, 120)}` : ""}` : "";
      }).filter(Boolean);
      if (visibleActiveRoles.length) {
        lines.push(`Active roles: ${visibleActiveRoles.join("; ")}.`);
      } else {
        const selectedRoles = roleReports
          .filter((entry) => entry?.selected || Number(entry?.uncheckedCount || 0) || Number(entry?.checkedCount || 0))
          .map((entry) => String(entry?.name || "").trim())
          .filter(Boolean)
          .slice(0, 6);
        lines.push(`Roles: ${selectedRoles.length ? selectedRoles.join(", ") : "No active roles recorded yet"}.`);
      }
      const roleTaskLines = roleReports
        .flatMap((entry) => (Array.isArray(entry?.unchecked) ? entry.unchecked : []).map((task) => ({
          role: String(entry?.name || "").trim(),
          task: compactProjectLine(task, 170)
        })))
        .filter((entry) => entry.role && entry.task)
        .slice(0, 6);
      if (roleTaskLines.length) {
        lines.push(`Role tasks: ${Number(roles.uncheckedCount || roleTaskLines.length || 0)} open, ${Number(roles.checkedCount || 0)} done.`);
        for (const entry of roleTaskLines) {
          lines.push(`- ${entry.role}: ${entry.task}`);
        }
      }
      return lines;
    };
    const lines = [];
    if (typeof runtime.buildProjectSystemStatePayload === "function") {
      const state = await runtime.buildProjectSystemStatePayload().catch(() => null);
      const panels = Array.isArray(state?.projectPanels) ? state.projectPanels : [];
      const matchingPanel = panels.find((panel) => projectMatchesMessage(panel, message));
      if (matchingPanel) {
        return formatProjectPanelStatus(matchingPanel);
      }
    }
    const pipelines = await runtime.listProjectPipelines({ limit: 20 }).catch(() => []);
    if (!Array.isArray(pipelines) || !pipelines.length) {
      lines.push("No active workspace projects found.");
      return lines;
    }
    lines.push(`I have ${pipelines.length} active project pipeline${pipelines.length === 1 ? "" : "s"} in the workspace.`);
    for (const pipeline of pipelines.slice(0, 8)) {
      const name = String(pipeline.projectName || pipeline.projectWorkKey || pipeline.id || "Unknown project").trim();
      const taskCount = Number(pipeline.taskCount || pipeline.tasks?.length || 0);
      const status = String(pipeline.status || pipeline.phase || "").trim();
      lines.push(`- ${name}${status ? ` [${status}]` : ""}${taskCount ? `: ${taskCount} task${taskCount === 1 ? "" : "s"}` : ""}`);
    }
    return lines;
  },
  buildQueueStatusSummary,
  buildRecentActivitySummary,
  buildScheduledJobsSummary,
  buildSystemStatusSummary: async () => {
    const lines = [];
    const plugins = typeof pluginManager?.listPlugins === "function" ? pluginManager.listPlugins() : [];
    const enabled = plugins.filter((p) => p?.enabled === true);
    const disabled = plugins.filter((p) => p?.enabled !== true);
    lines.push(
      enabled.length
        ? `System is running. ${enabled.length} plugin${enabled.length === 1 ? "" : "s"} active${disabled.length ? `, ${disabled.length} disabled` : ""}.`
        : "System running. No plugins currently enabled."
    );
    if (enabled.length) {
      lines.push("Active plugins:");
      for (const plugin of enabled) {
        lines.push(`- ${plugin.name || plugin.id} v${plugin.version || "?"}`);
      }
    }
    if (disabled.length) {
      lines.push("Disabled plugins:");
      for (const plugin of disabled) {
        lines.push(`- ${plugin.name || plugin.id}`);
      }
    }
    return lines;
  },
  buildToolConfigPayload,
  buildTodoSummaryLines: async (options = {}) => {
    const lines = await invokeOptionalCapability("todo.buildSummaryLines", ["Calendar plugin is unavailable."], options);
    return Array.isArray(lines) ? lines.map((entry) => String(entry || "").trim()).filter(Boolean) : [];
  },
  ensureUniqueOutputPath,
  answerWaitingTask,
  extractDocumentSearchQuery,
  extractFileReferenceCandidates,
  extractQuotedSegments,
  findTodoItemByReference: async (reference = "") => await invokeOptionalCapability("todo.findByReference", null, reference),
  formatDateForUser,
  formatDateTimeForUser,
  formatTimeForUser,
  fs,
  getActiveMailAgent,
  getCalendarSummaryScopeFromMessage,
  inspectSkillLibrarySkill,
  installSkillIntoWorkspace,
  isActivitySummaryRequest,
  isCalendarSummaryRequest,
  isCompletionSummaryRequest,
  isDailyBriefingRequest,
  isDateRequest,
  isDirectReadFileRequest,
  isDocumentOverviewRequest,
  isDocumentSearchRequest,
  isFailureSummaryRequest,
  isFinanceSummaryRequest,
  isHelpRequest,
  isInboxSummaryRequest,
  isMailStatusRequest,
  isOutputStatusRequest,
  isPathWithinAllowedRoots,
  isProjectStatusRequest,
  isQueueStatusRequest,
  isScheduledJobsRequest,
  isSystemStatusRequest,
  isTimeRequest,
  isTodayInboxSummaryRequest,
  isUserIdentityRequest,
  listAllTasks,
  listInstalledSkills,
  listObserverOutputFiles: (...args) => listObserverOutputFiles(...args),
  listTodoItems: async () => {
    const payload = await invokeOptionalCapability("todo.listItems", { items: [], open: [], completed: [], meta: { lastReminderAt: 0 }, summary: { openCount: 0, completedCount: 0 } });
    if (!payload || typeof payload !== "object") {
      return { items: [], open: [], completed: [], meta: { lastReminderAt: 0 }, summary: { openCount: 0, completedCount: 0 } };
    }
    const items = Array.isArray(payload.items) ? payload.items : [];
    const open = Array.isArray(payload.open) ? payload.open : items.filter((entry) => String(entry?.status || "").trim().toLowerCase() !== "completed");
    const completed = Array.isArray(payload.completed) ? payload.completed : items.filter((entry) => String(entry?.status || "").trim().toLowerCase() === "completed");
    return {
      ...payload,
      items,
      open,
      completed,
      meta: payload.meta && typeof payload.meta === "object" ? payload.meta : { lastReminderAt: 0 },
      summary: payload.summary && typeof payload.summary === "object"
        ? payload.summary
        : { openCount: open.length, completedCount: completed.length }
    };
  },
  normalizeContainerMountPathCandidate,
  normalizeDocumentContent,
  normalizeTodoReference: normalizeReferenceToken,
  normalizeWindowsPathCandidate,
  normalizeWorkspaceRelativePathCandidate,
  outputNameCandidateFromSource,
  parseDirectMailRequest,
  parseStandingMailWatchRequest,
  path,
  readUserProfileSummary,
  removeTodoItem: async (todoId = "", options = {}) => await invokeCapability("todo.removeItem", todoId, options),
  resolveSourcePathFromContainerPath,
  sanitizeSkillSlug,
  searchSkillLibrary,
  setTodoItemStatus: async (todoId = "", status = "completed", options = {}) => await invokeCapability("todo.setItemStatus", todoId, status, options),
  toolSendMail,
  upsertMailWatchRule
});

const {
  buildIntakeSystemPrompt,
  buildFocusedWorkerUserRequest,
  buildWorkerToolAccess,
  buildPromptReviewSampleMessage,
  buildWorkerSpecialtyPromptLines,
  buildWorkerSystemPrompt,
  filterDestructiveWriteCallsForInPlaceEdit,
  isEchoedToolResultEnvelope,
  normalizeWorkerDecisionEnvelope,
  taskRequestsInPlaceFileEdit
} = createObserverWorkerPrompting({
  INTAKE_TOOLS,
  OBSERVER_CONTAINER_OUTPUT_ROOT,
  OBSERVER_CONTAINER_WORKSPACE_ROOT,
  WORKER_TOOLS,
  buildDocumentSearchSummary,
  buildInstalledSkillsGuidanceNote,
  buildAgentSkillsGuidanceNote: () => agentSkillsService.buildAgentSkillsGuidanceNote(),
  buildPromptMemoryGuidanceNote,
  fs,
  getActiveProfile,
  getPluginToolsByScope: collectPluginToolsSync,
  selectToolsForTask,
  runPluginHook: async (hookName, payload) => {
    if (pluginManager && typeof pluginManager.runHook === "function") {
      return pluginManager.runHook(hookName, payload);
    }
    return payload;
  },
  loopLessonsHostPath: path.join(PROMPT_FILES_ROOT, "LOOP-LESSONS.md"),
  buildTaskCapabilityPromptLines,
  extractConcreteTaskFileTargets,
  extractTaskDirectiveValue: (...args) => getProjectsRuntime()?.extractTaskDirectiveValue?.(...args),
  getAgentPersonaName,
  getObserverConfig: () => observerConfig,
  getProjectNoChangeMinimumTargets,
  inferTaskCapabilityProfile,
  inferTaskSpecialty,
  isProjectCycleMessage: (...args) => getProjectsRuntime()?.isProjectCycleMessage?.(...args),
  normalizeContainerPathForComparison: (...args) => getProjectsRuntime()?.normalizeContainerPathForComparison?.(...args),
  normalizeToolCallRecord,
  normalizeToolName,
  parseToolCallArgs,
  queryRepairLessons
});
// Built-in worker tools run through Genesis (api.executeTool) so tool guards and observers apply.
const workerToolBridge = createGenesisWorkerToolBridge({
  api,
  workerTools: WORKER_TOOLS,
  executeWorkerToolCall,
  normalizeToolCallRecord,
  normalizeToolName,
  parseToolCallArgs
});
const { executeObserverRun: executeObserverRun } = createObserverExecutionRunner({
  annotateNovaSpeechText,
  buildPostToolDecisionInstruction,
  buildToolLoopStepDiagnostics,
  buildToolLoopStopMessage,
  buildToolLoopSummaryText,
  buildToolSemanticFailureMessage,
  buildToolExecutionBatches: ({ toolCalls = [] } = {}) => {
    const provider = pluginManager?.getCapability("buildToolExecutionBatches");
    if (typeof provider !== "function") {
      return [];
    }
    try {
      return provider({ toolCalls });
    } catch {
      return [];
    }
  },
  buildTranscriptForPrompt,
  buildVisionImagesFromAttachments,
  buildFocusedWorkerUserRequest,
  buildWorkerToolAccess,
  buildWorkerSystemPrompt,
  collectTrackedWorkspaceTargets,
  compactTaskText,
  createToolLoopDiagnostics,
  debugJsonEnvelopeWithPlanner,
  diffFileSnapshots,
  didInspectNamedTarget: (...args) => getProjectsRuntime()?.didInspectNamedTarget?.(...args),
  executeWorkerToolCall: (...args) => workerToolBridge.execute(...args),
  extractInspectionTargetKey,
  extractJsonObject,
  buildProjectCycleCompletionPolicy: (...args) => getProjectsRuntime()?.buildProjectCycleCompletionPolicy?.(...args),
  extractProjectCycleImplementationRoots: (...args) => getProjectsRuntime()?.extractProjectCycleImplementationRoots?.(...args),
  extractProjectCycleProjectRoot: (...args) => getProjectsRuntime()?.extractProjectCycleProjectRoot?.(...args),
  extractTaskDirectiveValue: (...args) => getProjectsRuntime()?.extractTaskDirectiveValue?.(...args),
  evaluateProjectCycleCompletionState: (...args) => getProjectsRuntime()?.evaluateProjectCycleCompletionState?.(...args),
  filterDestructiveWriteCallsForInPlaceEdit,
  formatToolResultForModel,
  getObserverConfig: () => observerConfig,
  getProjectNoChangeMinimumTargets,
  getToolResultSemantic,
  isConcreteImplementationInspectionTarget: (...args) => getProjectsRuntime()?.isConcreteImplementationInspectionTarget?.(...args),
  isEchoedToolResultEnvelope,
  isProjectCycleMessage: (...args) => getProjectsRuntime()?.isProjectCycleMessage?.(...args),
  isSemanticallySuccessfulToolResult,
  listObserverOutputFiles: (...args) => listObserverOutputFiles(...args),
  listTrackedWorkspaceFiles,
  normalizeAgentSelfReference,
  normalizeContainerPathForComparison: (...args) => getProjectsRuntime()?.normalizeContainerPathForComparison?.(...args),
  normalizeToolCallRecord,
  normalizeToolName,
  normalizeWorkerDecisionEnvelope,
  objectiveRequiresConcreteImprovement: (...args) => getProjectsRuntime()?.objectiveRequiresConcreteImprovement?.(...args),
  looksLikeCapabilityRefusalCompletionSummary,
  parseToolCallArgs,
  prepareAttachments,
  recordToolLoopStepDiagnostics,
  replanRepeatedToolLoopWithPlanner,
  retryJsonEnvelope,
  runOllamaPrompt,
  sanitizeSkillSlug,
  appendRepairLesson,
  appendSuccessLesson,
  appendProviderHistory: (...args) => taskFlightRecorder.appendProviderHistory(...args),
  appendToolStep: (...args) => taskFlightRecorder.appendToolStep(...args),
  buildTaskHarnessEval: async (taskId = "") => {
    const packet = await taskFlightRecorder.buildDebugPacket(taskId, { limit: 80 });
    return packet?.harnessEval || null;
  },
  writeProviderSummary: (...args) => taskFlightRecorder.writeProviderSummary(...args),
  OBSERVER_CONTAINER_WORKSPACE_ROOT,
  loopLessonsHostPath: path.join(PROMPT_FILES_ROOT, "LOOP-LESSONS.md"),
  runPluginHook: async (hookName, payload) => {
    if (pluginManager && typeof pluginManager.runHook === "function") {
      return pluginManager.runHook(hookName, payload);
    }
    return payload;
  }
});

const { selectDispatchableQueuedTask } = createObserverQueueDispatchSelection({
  TASK_QUEUE_IN_PROGRESS,
  findRecentProjectCycleMessageAttempt: (...args) => getProjectsRuntime()?.findRecentProjectCycleMessageAttempt?.(...args),
  findRecentProjectWorkAttempt: (...args) => getProjectsRuntime()?.findRecentProjectWorkAttempt?.(...args),
  getBrain,
  getBrainQueueLane,
  getProjectConfig,
  listTasksByFolder,
  normalizeOllamaBaseUrl
});

const {
  processNextQueuedTask: observerProcessNextQueuedTask,
  processQueuedTasksToCapacity: observerProcessQueuedTasksToCapacity
} = createObserverQueueProcessor({
  MAX_TASK_RESHAPE_ATTEMPTS,
  OBSERVER_CONTAINER_OUTPUT_ROOT,
  TASK_PROGRESS_HEARTBEAT_MS,
  TASK_QUEUE_DONE,
  TASK_QUEUE_INBOX,
  TASK_QUEUE_IN_PROGRESS,
  VISIBLE_COMPLETED_HISTORY_COUNT,
  WORKSPACE_ROOT,
  activeTaskControllers,
  readTaskToolSteps: (taskId) => taskFlightRecorder.readToolSteps(taskId, 200),
  addTodoItem: async (payload = {}) => await invokeCapability("todo.addItem", payload),
  appendFailureTelemetryEntry,
  broadcast,
  broadcastObserverEvent,
  buildCapabilityMismatchRetryMessage,
  buildCompletionReviewSummary,
  buildQueuedTaskExecutionPrompt,
  buildRetryTaskMeta,
  buildTodoTextFromWaitingQuestion,
  canReshapeTask,
  chooseAutomaticRetryBrainId,
  classifyFailureText,
  closeTaskRecord,
  compactTaskText,
  createQueuedTask,
  executeCreativeHandoffPass,
  executeEscalationReviewJob,
  executeHelperScoutJob,
  executeMailWatchJob,
  executeObserverRun,
  executeOpportunityScanJob,
  executeQuestionMaintenanceJob,
  executeRecreationJob,
  extractContainerPathCandidates,
  findIndexedTaskById,
  findRecentCronTaskRuns,
  formatDateTimeForUser,
  formatElapsedShort,
  formatEntityRef,
  fs,
  getAutoCloseCompletedInternalTaskReason,
  getBrain,
  getObserverConfig: () => observerConfig,
  getQueueConfig,
  getRoutingConfig,
  getTaskDispatchInFlight: () => taskDispatchInFlight,
  getTaskReshapeAttemptCount,
  getTaskRootId,
  isAutoCloseCompletedInternalTask,
  isCanonicalInProgressTaskRun,
  isCapabilityMismatchFailure,
  isImmediateInternalNoopCompletion,
  isRemoteParallelDispatchEnabled,
  isTodoBackedWaitingTask,
  isTransportFailoverFailure,
  listTasksByFolder,
  markTaskCriticalFailure,
  normalizeOllamaBaseUrl,
  path,
  persistTaskTransition,
  recordTaskReshapeReview,
  recoverConflictingInProgressLaneTasks,
  recoverStaleInProgressTasks,
  recoverStaleTaskDispatchLock,
  renderCreativeHandoffPacket,
  resolveSourcePathFromContainerPath,
  runPluginHook: async (hookName, payload) => {
    if (pluginManager && typeof pluginManager.runHook === "function") {
      return pluginManager.runHook(hookName, payload);
    }
    return payload;
  },
  runWorkerTaskPreflight,
  scheduleTaskDispatch,
  selectDispatchableQueuedTask,
  setTaskDispatchInFlight: (value) => {
    taskDispatchInFlight = value;
  },
  setTaskDispatchStartedAt: (value) => {
    taskDispatchStartedAt = value;
  },
  shouldKeepTaskVisible,
  shouldRouteWaitingTaskToTodo,
  summarizePayloadText,
  summarizeRunArtifacts,
  writeVolumeText
});

let processNextQueuedTaskExecutor = (...args) => observerProcessNextQueuedTask(...args);
let processQueuedTasksToCapacityExecutor = (...args) => observerProcessQueuedTasksToCapacity(...args);

const {
  findStaggeredAnchorMs,
  getCronMinGapMs,
  listCronRunEvents,
  listObserverOutputFiles,
  readCronStore,
  resolveContainerInspectablePath,
  resolveInspectablePath,
  writeCronStore
} = createObserverRuntimeFileCron({
  INSPECT_ROOTS,
  CONTAINER_INSPECT_ROOTS,
  OBSERVER_CONTAINER_WORKSPACE_ROOT,
  OBSERVER_OUTPUT_ROOT,
  compactTaskText,
  ensureObserverOutputDir,
  fs,
  listAllTasks,
  path
});

const triageTaskRequest = createPluginObservedTriageTaskRequest({
  compactHookText,
  getPluginManager: () => pluginManager,
  observerTriageTaskRequest
});

const promptReviewService = createPromptReviewService({
  buildIntakeSystemPrompt,
  buildPromptReviewSampleMessage,
  buildWorkerSystemPrompt,
  getBrain,
  getBrainQueueLane,
  listAvailableBrains
});

const taskLifecycleService = createPluginTaskLifecycleRuntimeService({
  abortActiveTask,
  answerWaitingTask,
  createQueuedTask,
  findTaskById,
  forceStopTask,
  readTaskHistory
});

const pluginHookedQueueProcessors = createPluginHookedQueueProcessors({
  getPluginManager: () => pluginManager,
  getProcessNextQueuedTaskExecutor: () => processNextQueuedTaskExecutor,
  getProcessQueuedTasksToCapacityExecutor: () => processQueuedTasksToCapacityExecutor
});

async function processNextQueuedTask(...args) {
  return await pluginHookedQueueProcessors.processNextQueuedTask(...args);
}

async function processQueuedTasksToCapacity(...args) {
  return await pluginHookedQueueProcessors.processQueuedTasksToCapacity(...args);
}

let tickObserverCronQueueExecutor = (...args) => tickObserverCronQueue(...args);
const pluginRuntimeContext = {
  MAX_TASK_RESHAPE_ATTEMPTS,
  OBSERVER_CONTAINER_OUTPUT_ROOT,
  OBSERVER_INPUT_HOST_ROOT,
  OBSERVER_OUTPUT_ROOT,
  PROJECT_MARKER_FILE_NAME: ".observer-project.json",
  TASK_QUEUE_CLOSED,
  executeObserverRun,
  stripNovaEmotionTags,
  addProjectRole: (...args) => getProjectsRuntime()?.addProjectRole?.(...args),
  activeProfile: ACTIVE_PROFILE,
  appendDailyAssistantMemory,
  appendSessionExchange,
  runIntakeWithOptionalRewrite,
  buildFailureReshapeMessage,
  buildProjectConfigPayload: (...args) => getProjectsRuntime()?.buildProjectConfigPayload?.(...args),
  buildProjectSystemStatePayload: (...args) => getProjectsRuntime()?.buildProjectSystemStatePayload?.(...args),
  buildMailStatus,
  mailDomainContext,
  buildWordPressSharedSecretHandle: (...args) => observerSecrets.buildWordPressSharedSecretHandle(...args),
  answerWaitingTask,
  canBrainHandleSpecialty,
  canReshapeTask,
  chooseIdleWorkerBrainForSpecialty,
  classifyFailureText,
  closeTaskRecord,
  compactTaskText,
  createQueuedTask,
  deleteSecretValue: (...args) => observerSecrets.deleteSecret(...args),
  extractContainerPathCandidates,
  fetchRecentMessagesForAgent,
  findActiveProjectCycleTask,
  findTaskById,
  fs,
  formatDateTimeForUser,
  getActiveMailAgent,
  getActiveProfile,
  getBrain,
  getBrainQueueLane,
  getMailState: () => mailState,
  getMailWatchRulesState: () => mailWatchRulesState,
  getObserverConfig: () => observerConfig,
  getProjectConfig,
  getProjectPipelineTrace: (...args) => getProjectsRuntime()?.getProjectPipelineTrace?.(...args),
  getRecentMailMessages: () => (Array.isArray(mailState?.recentMessages) ? mailState.recentMessages : []),
  getSecretValue: (...args) => observerSecrets.getSecret(...args),
  getTaskReshapeAttemptCount,
  hashRef,
  hasSecretValue: (...args) => observerSecrets.hasSecret(...args),
  hasMailCredentials,
  importRepositoryProjectToWorkspace,
  inferTaskCapabilityProfile,
  inferTaskSpecialty,
  inspectWorkspaceProject,
  listProjectPipelines: (...args) => getProjectsRuntime()?.listProjectPipelines?.(...args),
  listAvailableBrains,
  looksLikeEmailAddress,
  listAllTasks,
  listContainerWorkspaceProjects,
  listTasksByFolder,
  moveAgentMail,
  moveContainerPath,
  moveWorkspaceProjectToOutput,
  normalizeContainerMountPathCandidate,
  normalizeSecretHandle: (...args) => observerSecrets.normalizeSecretHandle(...args),
  normalizeProjectConfigInput,
  normalizeSummaryComparisonText,
  normalizeTaskDirectivePath,
  noteInteractiveActivity,
  opportunityScanState,
  path,
  pollActiveMailbox,
  pluginRuntimeRoot: PLUGIN_RUNTIME_ROOT,
  promptReviewService,
  processNextQueuedTask: (...args) => processNextQueuedTask(...args),
  processQueuedTasksToCapacity: (...args) => processQueuedTasksToCapacity(...args),
  promptFilesRoot: PROMPT_FILES_ROOT,
  promptMemoryCuratedPath: PROMPT_MEMORY_CURATED_PATH,
  promptMemoryDailyRoot: PROMPT_MEMORY_DAILY_ROOT,
  promptPersonalPath: PROMPT_PERSONAL_PATH,
  promptStateStore: sandboxStateStore,
  promptWorkspaceRoot: PROMPT_WORKSPACE_ROOT,
  readContainerFile,
  readJsonFileIfExists,
  readTextFileIfExists,
  readVolumeFile,
  runOllamaGenerate,
  removeProjectChecklistItem: (...args) => getProjectsRuntime()?.removeProjectChecklistItem?.(...args),
  removeProjectRole: (...args) => getProjectsRuntime()?.removeProjectRole?.(...args),
  saveObserverConfig,
  saveMailWatchRulesState,
  sendAgentMail,
  ensureRecreationJob,
  ensureOpportunityScanJob,
  setSecretValue: (...args) => observerSecrets.setSecret(...args),
  setObserverConfig: (nextConfig) => {
    observerConfig = nextConfig;
  },
  snapshotWorkspaceProjectToOutput,
  summarizeTaskCapabilities,
  syncWorkspaceProjectToRepositorySource,
  taskLifecycleService,
  taskQueueRoot: TASK_QUEUE_ROOT,
  coreTransactions: {
    proposeExternalEditTransaction: (...args) => workspaceTransactions.proposeExternalEditTransaction(...args),
    proposeExternalSideEffectTransaction: (...args) => workspaceTransactions.proposeExternalSideEffectTransaction(...args),
    completeExternalTransaction: (...args) => workspaceTransactions.completeExternalTransaction(...args),
    listTransactionsForTask: (...args) => workspaceTransactions.listTransactionsForTask(...args)
  },
  taskFlightRecorder: {
    appendHookTrace: (...args) => taskFlightRecorder.appendHookTrace(...args),
    buildDebugPacket: (...args) => taskFlightRecorder.buildDebugPacket(...args),
    buildHarnessEvalReport: (...args) => taskFlightRecorder.buildHarnessEvalReport(...args),
    validateProviderHistory: (...args) => taskFlightRecorder.validateProviderHistory(...args)
  },
  wordpressSiteRegistryPath: WORDPRESS_SITE_REGISTRY_PATH,
  iotDomain,
  writeContainerTextFile,
  writeVolumeText
};

// Nova's plugin manager is now the Genesis plugin api, seen through an adapter that keeps the
// calls Nova's modules make (runHook, getCapability, listTools, listPlugins, regressions).
pluginManager = createGenesisPluginManagerAdapter({ api, regressions, getActiveProfile: () => ACTIVE_PROFILE });
const pluginLoadErrors = [];

// Plugins that wrap Nova's queue or cron loop (capabilities) load after nova-runtime, so the
// wrappers are applied when Nova starts, not here.
function applyPluginWrappers() {
  const wrapProcessNextQueuedTask = pluginManager.getCapability("wrapProcessNextQueuedTask");
  if (typeof wrapProcessNextQueuedTask === "function") {
    processNextQueuedTaskExecutor = wrapProcessNextQueuedTask(processNextQueuedTaskExecutor);
  }
  const wrapProcessQueuedTasksToCapacity = pluginManager.getCapability("wrapProcessQueuedTasksToCapacity");
  if (typeof wrapProcessQueuedTasksToCapacity === "function") {
    processQueuedTasksToCapacityExecutor = wrapProcessQueuedTasksToCapacity(processQueuedTasksToCapacityExecutor);
  }
  const wrapCronTick = pluginManager.getCapability("wrapCronTick");
  if (typeof wrapCronTick === "function") {
    const wrappedTick = wrapCronTick((...args) => tickObserverCronQueue(...args));
    if (typeof wrappedTick === "function") {
      tickObserverCronQueueExecutor = wrappedTick;
    }
  }
}

api.setRuntimeContext(pluginRuntimeContext);

const tickObserverCronQueueRuntime = async (...args) => {
  const startedAt = Date.now();
  await pluginManager.runHook("cron:tick-started", {
    at: startedAt,
    source: "tickObserverCronQueue"
  });
  try {
    const response = await tickObserverCronQueueExecutor(...args);
    await pluginManager.runHook("cron:tick-completed", {
      at: Date.now(),
      durationMs: Date.now() - startedAt,
      source: "tickObserverCronQueue",
      ok: true,
      response: response || null
    });
    return response;
  } catch (error) {
    await pluginManager.runHook("cron:tick-completed", {
      at: Date.now(),
      durationMs: Date.now() - startedAt,
      source: "tickObserverCronQueue",
      ok: false,
      error: String(error?.message || error || "unknown error")
    });
    throw error;
  }
};

function buildComposition(app) {
  return {
  runtimeRouteArgs: {
    app,
    buildBrainActivitySnapshot,
    buildMailStatus,
    broadcast,
    clients,
    getAppTrustConfig,
    getActiveProfile,
    getBrainQueueLane,
    getConfiguredBrainEndpoints,
    getQdrantStatus: () => retrievalDomain.getStatus(),
    getObserverConfig: () => observerConfig,
    getObserverLanguage: () => observerLanguage,
    getObserverLexicon: () => observerLexicon,
    getProjectConfig,
    getQueueConfig,
    getRoutingConfig,
    inspectContainer,
    inspectOllamaEndpoint,
    inspectProviderEndpoint,
    listAvailableBrains,
    localOllamaBaseUrl: LOCAL_OLLAMA_BASE_URL,
    observerEventClients,
    ollamaContainer: OLLAMA_CONTAINER,
    queryGpuStatus,
    getToolResultSemantic,
    formatToolResultForModel,
    saveObserverConfig,
    scheduleTaskDispatch,
    setObserverConfig: (nextConfig) => {
      observerConfig = nextConfig;
    }
  },
  intakeRouteArgs: {
    agentBrains: AGENT_BRAINS,
    app,
    appendDailyQuestionLog,
    appendSessionExchange,
    annotateNovaSpeechText,
    broadcast,
    broadcastObserverEvent,
    createQueuedTask,
    formatEntityRef,
    getBrain,
    getHelperAnalysisForRequest,
    getObserverConfig: () => observerConfig,
    listObserverOutputFiles,
    normalizeSourceIdentityRecord,
    normalizeUserRequest,
    noteInteractiveActivity,
    parseEveryToMs,
    runHook: async (...args) => await pluginManager.runHook(...args),
    runIntakeWithOptionalRewrite,
    startHelperAnalysisForRequest,
    triageTaskRequest
  },
  observerConfigRouteArgs: {
    agentBrains: AGENT_BRAINS,
    app,
    buildBrainConfigPayload,
    buildProjectConfigPayload: (...args) => getProjectsRuntime()?.buildProjectConfigPayload?.(...args),
    buildProjectSystemStatePayload: (...args) => getProjectsRuntime()?.buildProjectSystemStatePayload?.(...args),
    buildSecretsCatalog,
    buildToolConfigPayload,
    defaultAppPropSlots,
    defaultAppReactionPathsByModel,
    defaultAppRoomTextures,
    deleteSecretValue,
    getAppTrustConfig,
    getBrainQueueLane,
    getObserverConfig: () => observerConfig,
    getSecretStatus,
    getProjectPipelineTrace: (...args) => getProjectsRuntime()?.getProjectPipelineTrace?.(...args),
    listAvailableBrains,
    listProjectPipelines: (...args) => getProjectsRuntime()?.listProjectPipelines?.(...args),
    listPublicAssetChoices,
    localOllamaBaseUrl: LOCAL_OLLAMA_BASE_URL,
    normalizeAppTrustConfig,
    normalizeProjectConfigInput,
    normalizePropScale,
    normalizeReactionPathsByModel,
    normalizeStylizationEffectPreset,
    normalizeStylizationFilterPreset,
    normalizeVoiceTrustProfile,
    sanitizeConfigId,
    sanitizeStringList,
    sanitizeTrustRecordForConfig,
    addProjectRole: (...args) => getProjectsRuntime()?.addProjectRole?.(...args),
    removeProjectChecklistItem: (...args) => getProjectsRuntime()?.removeProjectChecklistItem?.(...args),
    removeProjectRole: (...args) => getProjectsRuntime()?.removeProjectRole?.(...args),
    saveObserverConfig,
    saveVoicePatternStore,
    serializeBrainEndpointConfig,
    serializeBuiltInBrainConfig,
    serializeCustomBrainConfig,
    setSecretValue,
    setObserverConfig: (nextConfig) => {
      observerConfig = nextConfig;
    },
    setVoicePatternStore: (nextStore) => {
      voicePatternStore = nextStore;
    },
    updateToolConfig
  },
  workerExecutionRouteArgs: {
    app,
    fs,
    getActiveRegressionRun,
    getLatestRegressionRunReport,
    containerInspectRoots: CONTAINER_INSPECT_ROOTS,
    deleteContainerFile: async (target) => {
      await runObserverToolContainerNode(`
const fs = require("fs/promises");
async function main() {
  const payload = JSON.parse(await new Promise((resolve, reject) => {
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => resolve(input || "{}"));
    process.stdin.on("error", reject);
  }));
  const stat = await fs.stat(payload.target);
  if (!stat.isFile()) {
    throw new Error("only files can be deleted from the state browser");
  }
  await fs.rm(payload.target, { force: true });
  process.stdout.write(JSON.stringify({ ok: true }));
}
main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
`, { target }, { timeoutMs: 30000 });
    },
    deleteVolumeFile: async (target) => {
      const stat = await fs.stat(target);
      if (!stat.isFile()) {
        throw new Error("only files can be deleted from the state browser");
      }
      await fs.rm(target, { force: true });
    },
    listContainerFiles,
    listObserverOutputFiles,
    listRegressionSuites,
    listVolumeFiles,
    loadLatestRegressionRunReport,
    observerContainerWorkspaceRoot: OBSERVER_CONTAINER_WORKSPACE_ROOT,
    observerOutputRoot: OBSERVER_OUTPUT_ROOT,
    promptMemoryPersonalDailyRoot: PROMPT_MEMORY_PERSONAL_DAILY_ROOT,
    promptWorkspaceRoot: PROMPT_WORKSPACE_ROOT,
    publicRoot: path.join(__dirname, "public"),
    runtimeRoot: RUNTIME_ROOT,
    serverRoot: __dirname,
    path,
    readContainerFile,
    resetToSimpleProjectState,
    adminUiToken: ADMIN_UI_TOKEN,
    readVolumeFile,
    resolveContainerInspectablePath,
    resolveInspectablePath,
    resolveObserverOutputPath,
    taskQueueRoot: TASK_QUEUE_ROOT,
    runRegressionSuites
  },
  queueEngineRouteArgs: {
    abortActiveTask,
    app,
    appendDailyQuestionLog,
    answerWaitingTask,
    broadcastObserverEvent,
    buildTaskDebugPacket: (...args) => taskFlightRecorder.buildDebugPacket(...args),
    validateProviderHistory: (...args) => taskFlightRecorder.validateProviderHistory(...args),
    createQueuedTask,
    approveTransaction: (...args) => workspaceTransactions.approveTransaction(...args),
    persistTaskTransition,
    ensureRecreationJob,
    findRecentDuplicateQueuedTask,
    findTaskById,
    forceStopTask,
    getBrain,
    getHelperAnalysisForRequest,
    getObserverConfig: () => observerConfig,
    listAllTasks,
    listCronRunEvents,
    listTaskEvents,
    listTaskReshapeIssues,
    listTasksByFolder,
    listTransactionsForTask: (...args) => workspaceTransactions.listTransactionsForTask(...args),
    rollbackTransaction: (...args) => workspaceTransactions.rollbackTransaction(...args),
    rejectTransaction: (...args) => workspaceTransactions.rejectTransaction(...args),
    TASK_QUEUE_CLOSED,
    normalizeSourceIdentityRecord,
    normalizeUserRequest,
    noteInteractiveActivity,
    parseEveryToMs,
    processNextQueuedTask,
    readCronStore,
    readTaskHistory,
    removeTaskRecord,
    resetTaskReshapeIssueState,
    runIntakeWithOptionalRewrite,
    taskPathForStatus,
    taskQueueRoot: TASK_QUEUE_ROOT,
    workspaceTaskPath,
    writeCronStore,
    writeTask
  },
  cronRouteArgs: {
    app,
    broadcast,
    compactTaskText,
    createQueuedTask,
    getBrain,
    getCronMinGapMs,
    getMailWatchRulesState: () => mailWatchRulesState,
    getObserverConfig: () => observerConfig,
    getProjectConfig,
    listAllTasks,
    listCronRunEvents,
    parseEveryToMs,
    questionMaintenanceIntervalMs: QUESTION_MAINTENANCE_INTERVAL_MS,
    removeTaskRecord,
    runPluginHook: async (hookName = "", payload = {}) =>
      await pluginManager.runHook(String(hookName || "").trim(), payload),
    writeTask
  },
  initializeArgs: {
    backfillRecentMaintenanceMemory,
    ensureInitialDocumentIntelligence,
    ensurePromptWorkspaceScaffolding,
    loadDocumentRulesState,
    loadMailQuarantineLog,
    loadMailWatchRulesState,
    loadObserverConfig,
    loadObserverLanguage,
    loadObserverLexicon,
    loadOpportunityScanState,
    loadVoicePatternStore
  },
  startArgs: {
    app,
    archiveExpiredCompletedTasks,
    broadcast,
    closeCompletedInternalPeriodicTasks,
    ensureObserverToolContainer,
    ensureQuestionMaintenanceJob,
    ensureRecreationJob,
    getObserverConfig: () => observerConfig,
    modelWarmIntervalMs: MODEL_WARM_INTERVAL_MS,
    port: PORT,
    runPluginRuntimeHook: async (hookName = "", payload = {}) =>
      await pluginManager.runHook(String(hookName || "").trim(), {
        at: Date.now(),
        ...(payload && typeof payload === "object" ? payload : {})
      }),
    runQueueStorageMaintenance,
    scheduleTaskDispatch,
    taskRetentionSweepMs: TASK_RETENTION_SWEEP_MS,
    tickObserverCronQueue: tickObserverCronQueueRuntime,
    warmRuntimeBrains
  }
  };
}

let composition = null;
let lifecycle = null;

// Called from the plugin's registerRoutes({ app }).
async function registerRoutes(app) {
  composition = buildComposition(app);
  registerProfileRoutes(app);
  registerObserverIotRoutes({
    app,
    dirname: __dirname,
    iotDomain,
    noteInteractiveActivity
  });
  
  registerAgentSkillRoutes({
    app,
    agentSkillsService,
    noteInteractiveActivity
  });
  registerRuntimeRoutes(composition.runtimeRouteArgs);
  registerIntakeRoutingRoutes(composition.intakeRouteArgs);
  registerObserverConfigRoutes(composition.observerConfigRouteArgs);
  registerWorkerExecutionRoutes(composition.workerExecutionRouteArgs);
  registerQueueEngineRoutes(composition.queueEngineRouteArgs);
  registerCronRoutes(composition.cronRouteArgs);
}

// Loads Nova's config and state. Called from the plugin's init(), before other plugins load.
async function initialize() {
  await initializeObserverRuntime({ ...buildComposition(null).initializeArgs, deferHeavyInitialization: true });
}

// Starts Nova's queue, cron, warm-up and maintenance timers. Called on runtime:startup.
async function start() {
  if (lifecycle) return lifecycle;
  try {
    const brains = await brainRegistrySync.reconcile();
    if (brains.source !== "registry") console.log(`[nova] brains: ${brains.source === "seeded" ? "seeded model-provider registry from Nova config" : "model-provider not available; using Nova config"}`);
  } catch (error) {
    pluginLoadErrors.push(`brain registry sync failed: ${String(error?.message || error)}`);
  }
  try {
    const secrets = await observerSecrets.migrateLegacySecrets();
    if (secrets.migrated) console.log(`[nova] secrets: moved ${secrets.copied.length} from the old Nova keychain entries to the secrets plugin (${secrets.skipped.length} already there)`);
    else if (secrets.reason === "secrets plugin not available") console.log("[nova] secrets: catalog secrets plugin not available; using the old Nova keychain entries");
  } catch (error) {
    pluginLoadErrors.push(`secrets migration failed: ${String(error?.message || error)}`);
  }
  try {
    if (!(await syncSandboxConfig())) console.log("[nova] sandbox: catalog sandbox plugin not available");
  } catch (error) {
    pluginLoadErrors.push(`sandbox config sync failed: ${String(error?.message || error)}`);
  }
  try {
    if (!(await memoryTrustDomain.syncMemoryConfig())) console.log("[nova] memory: catalog memory plugin not available");
  } catch (error) {
    pluginLoadErrors.push(`memory config sync failed: ${String(error?.message || error)}`);
  }
  try {
    if (!(await syncRetrievalConfig())) console.log("[nova] documents: catalog retrieval plugin not available");
  } catch (error) {
    pluginLoadErrors.push(`retrieval config sync failed: ${String(error?.message || error)}`);
  }
  applyPluginWrappers();
  try {
    await refreshPluginToolCatalogCache();
  } catch (error) {
    pluginLoadErrors.push(`plugin tool catalog failed: ${String(error?.message || error)}`);
  }
  const { initializeArgs, startArgs } = composition || buildComposition(null);
  lifecycle = startNovaLifecycle({
    ...startArgs,
    clients,
    observerEventClients,
    listAllTasks,
    runDeferredRuntimeInitialization: async () => await runDeferredObserverRuntimeInitialization(initializeArgs)
  });
  return lifecycle;
}

async function stop(reason = "shutdown") {
  await lifecycle?.stop?.(reason);
  lifecycle = null;
}

return {
  initialize,
  registerRoutes,
  start,
  stop,
  runtimeContext: pluginRuntimeContext,
  pluginLoadErrors,
  getObserverConfig: () => observerConfig,
  getVoiceProfileCount: () => Array.isArray(voicePatternStore?.profiles)
    ? voicePatternStore.profiles.filter((profile) => Array.isArray(profile?.signature) && profile.signature.length).length
    : 0,
  isVoiceLockDisabled: () => observerConfig?.security?.voiceLockDisabled === true,
  registerWorkerTools: () => workerToolBridge.register(),
  buildAutonomyHost: () => buildAutonomyHost(),
  attachAutonomy,
  buildIdentityHost: () => buildIdentityHost(),
  attachIdentity,
  onBrainRegistryChanged: (payload) => brainRegistrySync.onRegistryChanged(payload),
  // workspace:transaction-event from the catalog workspace plugin -> Nova's event stream.
  onWorkspaceTransactionEvent: (event) => emitCoreEvent(event),
  createQueuedTask,
  findTaskById,
  listAllTasks,
  abortActiveTask,
  answerWaitingTask,
  runIntakeWithOptionalRewrite,
  scheduleTaskDispatch
};
}
