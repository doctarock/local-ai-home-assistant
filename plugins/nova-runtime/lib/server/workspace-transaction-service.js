// Nova's workspace transactions run in the catalog "workspace" plugin (workspace:txn:*), which
// owns the engine, the records and the checkpoints. This keeps the API the rest of Nova uses
// (worker tools, task routes, the flight recorder, coreTransactions for plugins) and resolves
// Nova's relative tool paths to container paths before calling. Transaction events come back
// through the "workspace:transaction-event" hook (nova-runtime-plugin.js -> emitCoreEvent).

const WORKSPACE_UNAVAILABLE = "Workspace transactions are unavailable: the catalog workspace plugin is not loaded.";

export function createWorkspaceTransactionService({
  getCapability = () => null,
  resolveToolPath = (value = "") => String(value || "")
} = {}) {
  async function call(name, args) {
    const handler = getCapability(name);
    if (typeof handler !== "function") throw new Error(WORKSPACE_UNAVAILABLE);
    return handler(args);
  }

  const resolved = (value) => (value == null || value === "" ? value : resolveToolPath(value));

  function withResolvedPath(args = {}) {
    const target = args.path ?? args.target ?? args.filePath ?? args.file;
    return { ...args, path: resolved(target) };
  }

  function withResolvedMove(args = {}) {
    return { ...args, fromPath: resolved(args.fromPath ?? args.from), toPath: resolved(args.toPath ?? args.to) };
  }

  return {
    transactWriteFile: (args = {}, context = {}) => call("workspace:txn:write-file", { args: withResolvedPath(args), context }),
    transactEditFile: (args = {}, context = {}) => call("workspace:txn:edit-file", { args: withResolvedPath(args), context }),
    transactMovePath: (args = {}, context = {}) => call("workspace:txn:move-path", { args: withResolvedMove(args), context }),
    proposeExternalEditTransaction: (input = {}, context = {}) => call("workspace:txn:propose-external-edit", { input, context }),
    proposeExternalSideEffectTransaction: (input = {}, context = {}) => call("workspace:txn:propose-side-effect", { input, context }),
    completeExternalTransaction: (transactionId = "", result = {}) => call("workspace:txn:complete-external", { transactionId, result }),
    approveTransaction: (transactionId = "", decision = {}) => call("workspace:txn:approve", { transactionId, decision }),
    rejectTransaction: (transactionId = "", decision = {}) => call("workspace:txn:reject", { transactionId, decision }),
    applyApprovedTransaction: (transactionId = "") => call("workspace:txn:apply-approved", { transactionId }),
    rollbackTransaction: (transactionId = "", options = {}) => call("workspace:txn:rollback", { transactionId, options }),
    readTransaction: (transactionId = "") => call("workspace:txn:get", { transactionId }),
    // The flight recorder and task views read these on every task; without the plugin, none.
    listTransactionsForTask: async (taskId = "") => {
      const handler = getCapability("workspace:txn:list");
      return typeof handler === "function" ? handler({ taskId }) : [];
    },
    validateReadBasis: (target = "", expectedHash = "") => call("workspace:txn:validate-read-basis", { path: target, expectedHash })
  };
}
