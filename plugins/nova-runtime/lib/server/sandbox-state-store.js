// Nova's prompt files and memory live inside the sandbox state volume. Nova's code still names
// them by host path (under promptWorkspaceRoot); this store maps those paths to the container
// workspace and runs the file operation there through the catalog sandbox plugin. Any other path
// goes to the host filesystem.

export function createSandboxStateStore({
  call,
  fs,
  path,
  promptWorkspaceRoot = "",
  observerContainerWorkspaceRoot = ""
} = {}) {
  function normalizeHostPath(value = "") {
    return path.resolve(String(value || "")).replaceAll("\\", "/");
  }

  function normalizeContainerPath(value = "") {
    return String(value || "").replaceAll("\\", "/").replace(/\/+/g, "/");
  }

  function isInsideRoot(target = "", root = "") {
    const normalizedTarget = normalizeHostPath(target);
    const normalizedRoot = normalizeHostPath(root).replace(/\/+$/g, "");
    return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(`${normalizedRoot}/`);
  }

  function isInsideContainerRoot(target = "", root = "") {
    const normalizedTarget = normalizeContainerPath(target);
    const normalizedRoot = normalizeContainerPath(root).replace(/\/+$/g, "");
    return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(`${normalizedRoot}/`);
  }

  function toContainerPath(filePath = "") {
    const raw = String(filePath || "");
    if (observerContainerWorkspaceRoot && isInsideContainerRoot(raw, observerContainerWorkspaceRoot)) {
      return normalizeContainerPath(raw);
    }
    if (promptWorkspaceRoot && isInsideRoot(raw, promptWorkspaceRoot)) {
      const relative = normalizeHostPath(raw).slice(normalizeHostPath(promptWorkspaceRoot).replace(/\/+$/g, "").length).replace(/^\/+/, "");
      return relative ? `${observerContainerWorkspaceRoot}/${relative}` : observerContainerWorkspaceRoot;
    }
    return "";
  }

  function isSandboxStatePath(filePath = "") {
    return Boolean(toContainerPath(filePath));
  }

  async function readFile(filePath, encoding = "utf8") {
    const containerPath = toContainerPath(filePath);
    if (!containerPath) return fs.readFile(filePath, encoding);
    return String((await call("sandbox:read-file", { filePath: containerPath }))?.content || "");
  }

  async function writeFile(filePath, content, encoding = "utf8") {
    const containerPath = toContainerPath(filePath);
    if (!containerPath) return fs.writeFile(filePath, content, encoding);
    await call("sandbox:write-file", { filePath: containerPath, content: String(content || "") });
  }

  async function appendFile(filePath, content, encoding = "utf8") {
    const containerPath = toContainerPath(filePath);
    if (!containerPath) return fs.appendFile(filePath, content, encoding);
    await call("sandbox:append-file", { filePath: containerPath, content: String(content || "") });
  }

  async function mkdir(dirPath, options = {}) {
    const containerPath = toContainerPath(dirPath);
    if (!containerPath) return fs.mkdir(dirPath, options);
    await call("sandbox:mkdir", { filePath: containerPath });
  }

  async function access(filePath) {
    const containerPath = toContainerPath(filePath);
    if (!containerPath) return fs.access(filePath);
    const result = await call("sandbox:exists", { filePath: containerPath });
    if (!result?.exists) {
      const error = new Error(`ENOENT: no such file or directory, access '${containerPath}'`);
      error.code = "ENOENT";
      throw error;
    }
    return { ok: true };
  }

  async function stat(filePath) {
    const containerPath = toContainerPath(filePath);
    if (!containerPath) return fs.stat(filePath);
    const result = await call("sandbox:stat", { filePath: containerPath });
    return {
      isFile: () => result.isFile === true,
      isDirectory: () => result.isDirectory === true,
      size: Number(result.size || 0),
      mtimeMs: Number(result.mtimeMs || 0)
    };
  }

  async function readdir(dirPath, options = {}) {
    const containerPath = toContainerPath(dirPath);
    if (!containerPath) return fs.readdir(dirPath, options);
    const result = await call("sandbox:readdir", { filePath: containerPath });
    const entries = Array.isArray(result?.entries) ? result.entries : [];
    if (options?.withFileTypes) {
      return entries.map((entry) => ({
        name: entry.name,
        isFile: () => entry.type === "file",
        isDirectory: () => entry.type === "dir"
      }));
    }
    return entries.map((entry) => entry.name);
  }

  async function rm(filePath, options = {}) {
    const containerPath = toContainerPath(filePath);
    if (!containerPath) return fs.rm(filePath, options);
    await call("sandbox:rm", { filePath: containerPath, recursive: options?.recursive === true, force: options?.force === true });
  }

  async function rename(oldPath, newPath) {
    const oldContainerPath = toContainerPath(oldPath);
    const newContainerPath = toContainerPath(newPath);
    if (!oldContainerPath && !newContainerPath) return fs.rename(oldPath, newPath);
    if (!oldContainerPath || !newContainerPath) throw new Error("cannot rename between host filesystem and sandbox state");
    await call("sandbox:rename", { filePath: oldContainerPath, newPath: newContainerPath });
  }

  async function appendText(filePath, content) {
    return appendFile(filePath, content, "utf8");
  }

  async function writeText(filePath, content) {
    return writeFile(filePath, content, "utf8");
  }

  async function fileExists(filePath) {
    try {
      await access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async function ensureFile(filePath, content) {
    if (await fileExists(filePath)) return;
    await writeText(filePath, content);
  }

  async function readText(filePath) {
    return readFile(filePath, "utf8");
  }

  return {
    access,
    appendFile,
    appendText,
    fileExists,
    isSandboxStatePath,
    mkdir,
    readFile,
    readText,
    readdir,
    rename,
    rm,
    stat,
    toContainerPath,
    writeFile,
    writeText,
    ensureFile,
    fs: { ...fs, access, appendFile, mkdir, readFile, readdir, rename, rm, stat, writeFile }
  };
}
