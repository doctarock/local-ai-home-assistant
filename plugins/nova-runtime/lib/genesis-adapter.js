import { NOVA_TOOL_OWNER } from "./server/genesis-worker-tools.js";

// Nova's modules were written against Nova's own plugin manager. This adapter gives them the
// same calls on top of the Genesis plugin api, so the modules run unchanged.
//
// The one behavioural change is at the tool boundary. Nova ran another plugin's tool by
// emitting "intake:tool-call" and letting the owning plugin answer it. Genesis 1.7+ tools may
// have real handlers instead, and every call should pass the tool:before-execute guards and
// tool:after-execute observers. So a tool call for a registered tool goes through
// api.executeTool, which runs the handler, or the same "intake:tool-call" fallback for tools
// registered without one (Nova-era plugins), and applies the guards either way.

export function createGenesisPluginManagerAdapter({ api, regressions = {}, getActiveProfile = () => ({}) } = {}) {
  if (!api) {
    throw new Error("nova-runtime: the Genesis plugin api is required");
  }

  // Nova's own built-in tools are registered with Genesis too (for guards and other plugins),
  // but Nova lists and runs them from its own table, so they are not "plugin tools" here.
  function listTools() {
    const tools = typeof api.listTools === "function" ? api.listTools() : [];
    return tools.filter((tool) => tool?.pluginId !== NOVA_TOOL_OWNER);
  }

  function findTool(name = "") {
    const normalized = String(name || "").trim();
    return normalized ? listTools().find((tool) => tool.name === normalized) || null : null;
  }

  async function runToolCall(payload = {}) {
    const name = String(payload?.name || "").trim();
    const tool = findTool(name);
    if (!tool) {
      return null;
    }
    const outcome = await api.executeTool(name, payload.args && typeof payload.args === "object" ? payload.args : {}, {
      source: "nova",
      taskId: String(payload.taskId || payload.args?.taskId || "").trim() || undefined,
      toolCall: payload.toolCall || payload.normalized || null
    });
    if (outcome?.denied) {
      throw new Error(`tool ${name} was refused${outcome.deniedBy ? ` by ${outcome.deniedBy}` : ""}: ${outcome.error || "denied"}`);
    }
    if (outcome?.handled) {
      return { ...payload, handled: true, pluginId: outcome.pluginId || tool.pluginId || "", result: outcome.result ?? null };
    }
    return null;
  }

  async function runHook(name = "", payload = undefined) {
    const hookName = String(name || "").trim();
    if (hookName === "intake:tool-call" && payload && payload.handled !== true) {
      const handled = await runToolCall(payload);
      if (handled) {
        return handled;
      }
    }
    return await api.runHook(hookName, payload);
  }

  function listPlugins() {
    return typeof api.listPlugins === "function" ? api.listPlugins() : [];
  }

  return {
    runHook,
    getCapability: (name = "") => api.getCapability(name),
    listCapabilityProviders: (name = "") => api.listCapabilityProviders?.(name) || [],
    listTools,
    executeTool: (name, args, context) => api.executeTool(name, args, context),
    listPlugins,
    isPluginEnabled: (pluginId = "") => listPlugins().some((plugin) => plugin.id === pluginId && plugin.enabled !== false),
    listRegressionSuites: (context = {}) => regressions.listRegressionSuites?.(context) || [],
    runInternalRegressionCase: async (testCase = {}, context = {}) =>
      (await regressions.runInternalRegressionCase?.(testCase, context)) ?? null,
    setRuntimeContext: (context = {}) => api.setRuntimeContext(context),
    getActiveProfile,
    // Genesis registers plugin routes itself.
    registerRoutes: async () => {}
  };
}
