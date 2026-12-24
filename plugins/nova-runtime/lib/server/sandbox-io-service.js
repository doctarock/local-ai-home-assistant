import { compressShellResult } from './output-semantic-compression.js';

// File reads inside the sandbox go through the catalog sandbox plugin (`call`). runGatewayShell
// is the host's own PowerShell, not the sandbox.
export function createSandboxIoService({
  call,
  runCommand
} = {}) {
  function stripAnsi(value) {
    return String(value || "").replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "").trim();
  }

  function quoteShellPath(value) {
    return `'${String(value).replace(/'/g, `'\"'\"'`)}'`;
  }

  function quotePowerShellString(value) {
    return `'${String(value || "").replace(/'/g, "''")}'`;
  }

  async function runGatewayShell(command, { input } = {}) {
    const result = await runCommand("powershell", [
      "-NoLogo",
      "-NoProfile",
      "-Command",
      command
    ], { input });

    // The raw result is kept; the compressed form rides along for callers that want it.
    if (result) {
      const compressed = await compressShellResult(result, command, {
        expectation: 'execute gateway shell command',
        minDensity: 50,
        stripRaw: false
      });
      result.__semantic = compressed.semantic;
      result.__modelFormat = compressed.modelFormat;
      result.__validation = compressed.validation;
    }

    return result;
  }

  async function listContainerFiles(rootPath) {
    const result = await call("sandbox:list-files", { rootPath, maxDepth: 3 });
    return Array.isArray(result?.entries) ? result.entries : [];
  }

  async function readContainerFile(filePath) {
    return String((await call("sandbox:read-file", { filePath }))?.content || "");
  }

  // { path, size, contentBase64 }
  async function readContainerFileBuffer(target, { maxBytes = 0 } = {}) {
    return call("sandbox:read-file-buffer", { filePath: target, maxBytes });
  }

  return {
    listContainerFiles,
    quotePowerShellString,
    quoteShellPath,
    readContainerFile,
    readContainerFileBuffer,
    runGatewayShell,
    stripAnsi
  };
}
