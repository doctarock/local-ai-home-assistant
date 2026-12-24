// Nova's built-in worker tools (files, shell, web, documents, skills, Home Assistant ...) as
// Genesis tools.
//
// nova-runtime registers each one with api.registerTool, and the worker loop runs them through
// api.executeTool, so tool:before-execute guards, tool:execute-started observers and
// tool:after-execute transforms (server-ops policy and redaction, cognition, tracing) apply to
// Nova's own tools as well as to plugin tools. Nova's permission rules and approvals still run
// inside the tool, for every caller. Nova's prompts list these tools from its own table, so the
// adapter leaves them out of the plugin tool catalog (NOVA_TOOL_OWNER).

export const NOVA_TOOL_OWNER = "nova-runtime";

// The names nova-runtime's manifest permits; a test keeps this in step with WORKER_TOOLS.
export const NOVA_WORKER_TOOL_NAMES = Object.freeze([
  "list_files", "read_document", "read_file", "write_file", "edit_file", "move_path",
  "update_daily_personal_notes", "shell_command", "web_fetch", "search_documents",
  "search_skill_library", "inspect_skill_library", "install_skill", "request_skill_installation",
  "request_tool_addition", "list_installed_skills", "export_pdf", "read_pdf", "zip", "unzip",
  "iot_ha_list_instances", "iot_ha_save_instance", "iot_ha_remove_instance", "iot_ha_test_connection",
  "iot_list_devices", "iot_get_state", "iot_call_service", "iot_turn_on", "iot_turn_off", "iot_toggle",
  "iot_call_ha", "search_agent_skills", "run_agent_skill"
]);

const HIGH_RISK = new Set([
  "shell_command", "install_skill", "iot_ha_save_instance", "iot_ha_remove_instance", "iot_call_service",
  "iot_turn_on", "iot_turn_off", "iot_toggle", "iot_call_ha"
]);
const MEDIUM_RISK = new Set([
  "write_file", "edit_file", "move_path", "update_daily_personal_notes", "export_pdf", "zip", "unzip",
  "request_skill_installation", "request_tool_addition", "run_agent_skill"
]);

export function workerToolRisk(name = "") {
  if (HIGH_RISK.has(name)) return "high";
  if (MEDIUM_RISK.has(name)) return "medium";
  return "normal";
}

// Nova describes parameters compactly ({ path: "string", mode: "append|replace" }); Genesis tools
// carry JSON Schema.
export function toJsonSchemaParameters(compact = {}) {
  const properties = {};
  for (const [key, spec] of Object.entries(compact && typeof compact === "object" ? compact : {})) {
    const text = String(spec || "string").trim();
    if (["string", "number", "boolean", "array", "object"].includes(text)) {
      properties[key] = { type: text };
    } else if (text.includes("|")) {
      properties[key] = { type: "string", enum: text.split("|").map((value) => value.trim()).filter(Boolean) };
    } else {
      properties[key] = { type: "string", description: text };
    }
  }
  return { type: "object", properties };
}

export function createGenesisWorkerToolBridge({
  api,
  workerTools = [],
  executeWorkerToolCall,
  normalizeToolCallRecord = (call) => call,
  normalizeToolName = (name) => String(name || "").trim(),
  parseToolCallArgs = () => ({})
} = {}) {
  const registered = new Set();

  function toolCallFor(name, args, original = null) {
    const base = original && typeof original === "object" ? original : {};
    return {
      ...base,
      type: "function",
      function: { ...(base.function || {}), name, arguments: JSON.stringify(args && typeof args === "object" ? args : {}) }
    };
  }

  function register() {
    if (typeof api?.registerTool !== "function") return [];
    for (const tool of workerTools) {
      const name = String(tool?.name || "").trim();
      if (!name) continue;
      const descriptor = api.registerTool({
        name,
        description: String(tool.description || ""),
        parameters: toJsonSchemaParameters(tool.parameters),
        scopes: ["worker"],
        risk: workerToolRisk(name)
      }, (args = {}, context = {}) =>
        executeWorkerToolCall(toolCallFor(name, args, context.toolCall), context.workerContext || {}));
      if (descriptor) registered.add(name);
    }
    return [...registered];
  }

  // What the worker loop calls instead of executeWorkerToolCall.
  async function execute(toolCall, workerContext = {}) {
    const normalized = normalizeToolCallRecord(toolCall);
    const name = normalizeToolName(normalized?.function?.name || "");
    if (!registered.has(name) || typeof api?.executeTool !== "function") {
      return executeWorkerToolCall(toolCall, workerContext);
    }
    const taskContext = workerContext?.taskContext || {};
    const outcome = await api.executeTool(name, parseToolCallArgs(normalized), {
      source: "nova",
      taskId: String(taskContext.taskId || "").trim() || undefined,
      sessionId: String(taskContext.sessionId || "").trim() || undefined,
      toolCall: normalized,
      workerContext
    });
    if (outcome?.denied) {
      throw new Error(`tool ${name} was refused${outcome.deniedBy ? ` by ${outcome.deniedBy}` : ""}: ${outcome.error || "denied"}`);
    }
    if (!outcome?.handled) {
      return executeWorkerToolCall(toolCall, workerContext);
    }
    return outcome.result;
  }

  return { register, execute, registeredNames: () => [...registered] };
}
