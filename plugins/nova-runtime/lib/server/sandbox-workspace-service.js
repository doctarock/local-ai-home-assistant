export function createSandboxWorkspaceService({
  ensureObserverToolContainer,
  observerContainerInputRoot,
  observerContainerOutputRoot,
  observerContainerProjectsRoot,
  runObserverToolContainerNode,
  runContainerShell,
  callWorkspace,
  observerContainerWorkspaceRoot,
  quoteShellPath
} = {}) {
  // Nova marks the projects it imports with its own marker file; the catalog workspace plugin
  // recognises it alongside Genesis's.
  const WORKSPACE_PROJECT_MARKER_FILE = ".observer-project.json";
  const workspaceProjectsRoot = String(observerContainerProjectsRoot || `${observerContainerWorkspaceRoot}/projects`).trim();
  const projectTimeout = (value) => Math.max(1000, Math.min(Number(value || 120000), 300000));

  // Project folders are the catalog workspace plugin's (workspace:list-projects, summarize-,
  // import-, move-, copy- and archive-project); these keep Nova's names and result shapes.
  async function archiveWorkspaceProjectsToOutput(projects = [], { archiveRoot = "", timeoutMs = 120000 } = {}) {
    const normalizedProjects = Array.isArray(projects)
      ? projects
        .map((entry) => ({
          name: String(entry?.targetName || entry?.name || "").trim(),
          path: String(entry?.path || "").trim()
        }))
        .filter((entry) => entry.name && entry.path)
      : [];
    if (!normalizedProjects.length) {
      return [];
    }
    const effectiveArchiveRoot = String(archiveRoot || "").trim()
      || `${observerContainerOutputRoot}/workspace-archive/${new Date().toISOString().replace(/[:.]/g, "-")}`;
    const archived = [];
    for (const project of normalizedProjects) {
      const result = await callWorkspace("workspace:archive-project", {
        projectPath: project.path,
        archiveRoot: effectiveArchiveRoot,
        name: project.name,
        timeoutMs: projectTimeout(timeoutMs)
      });
      archived.push({ name: project.name, targetPath: result.archivedTo });
    }
    return archived;
  }

  // Marked projects, and unmarked folders that look like projects (Nova's discovery).
  async function listContainerWorkspaceProjects() {
    const result = await callWorkspace("workspace:list-projects", { projectsRoot: workspaceProjectsRoot, discover: true });
    return (Array.isArray(result?.projects) ? result.projects : []).map((project) => ({
      name: project.name,
      path: project.path,
      modifiedAt: Number(project.modifiedAt || 0),
      explicitMarker: project.explicitMarker === true,
      sourceName: String(project.sourceName || "").trim(),
      importedAt: Number(project.importedAt || 0) || null
    }));
  }

  async function listFilesInContainer(target, { recursive = false, limit = 200 } = {}) {
    return runObserverToolContainerNode(`
const fs = require("fs/promises");
const path = require("path");
async function main() {
  const payload = JSON.parse(await new Promise((resolve, reject) => {
    let input = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { input += chunk; });
    process.stdin.on("end", () => resolve(input || "{}"));
    process.stdin.on("error", reject);
  }));
  const output = [];
  async function walk(currentPath, depth = 0) {
    if (output.length >= payload.limit) return;
    const entries = await fs.readdir(currentPath, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const fullPath = path.posix.join(currentPath, entry.name);
      output.push({ path: fullPath, type: entry.isDirectory() ? "dir" : "file" });
      if (payload.recursive && entry.isDirectory() && depth < 4 && output.length < payload.limit) {
        await walk(fullPath, depth + 1);
      }
      if (output.length >= payload.limit) break;
    }
  }
  await walk(payload.target);
  process.stdout.write(JSON.stringify({ root: payload.target, entries: output }));
}
main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
`, {
      target,
      recursive: Boolean(recursive),
      limit: Math.max(1, Math.min(Number(limit || 200), 500))
    }, { timeoutMs: 60000 });
  }

  // Plain text operations in the container are the catalog workspace plugin's
  // (workspace:write-text-file / edit-text-file / move-path; same behaviour as before).
  async function writeContainerTextFile(target, content, { append = false, timeoutMs = 30000 } = {}) {
    return callWorkspace("workspace:write-text-file", { filePath: target, content: String(content || ""), append: Boolean(append), timeoutMs });
  }

  async function editContainerTextFile(target, { edits = [], oldText = "", newText = "", replaceAll = false, expectedReplacements = null, timeoutMs = 30000 } = {}) {
    return callWorkspace("workspace:edit-text-file", { filePath: target, edits, oldText, newText, replaceAll: Boolean(replaceAll), expectedReplacements, timeoutMs });
  }

  async function moveContainerPath(from, to, { overwrite = false, timeoutMs = 30000 } = {}) {
    return callWorkspace("workspace:move-path", { from, to, overwrite: Boolean(overwrite), timeoutMs });
  }

  async function runSandboxShell(command, { timeoutMs = 60000 } = {}) {
    const normalizedCommand = String(command || "").trim();
    if (!normalizedCommand) {
      throw new Error("command is required");
    }
    await ensureObserverToolContainer();
    const result = await runContainerShell(`cd ${quoteShellPath(observerContainerWorkspaceRoot)} && ${normalizedCommand}`, {
      timeoutMs: Math.max(1000, Math.min(Number(timeoutMs || 60000), 360000))
    });
    return {
      code: result.code,
      stdout: result.stdout,
      stderr: result.stderr,
      timedOut: result.timedOut
    };
  }

  async function inspectWorkspaceProject(project) {
    if (!project?.name || !project?.path) {
      return null;
    }
    return callWorkspace("workspace:summarize-project", { projectPath: project.path, projectName: project.name, timeoutMs: 60000 });
  }

  // Moves an incoming repository from the input folder into the workspace and marks it.
  async function importRepositoryProjectToWorkspace(project, { timeoutMs = 120000 } = {}) {
    const sourceName = String(project?.sourceName || "").trim();
    const targetName = String(project?.targetName || "").trim();
    if (!sourceName || !targetName) {
      return null;
    }
    const destination = `${workspaceProjectsRoot}/${targetName}`;
    const importedAt = Date.now();
    await callWorkspace("workspace:import-project", {
      projectPath: destination,
      sourcePath: `${observerContainerInputRoot}/${sourceName}`,
      markerFile: WORKSPACE_PROJECT_MARKER_FILE,
      meta: { version: 1, projectName: targetName, sourceName, importedAt },
      timeoutMs: projectTimeout(timeoutMs)
    });
    return {
      projectName: targetName,
      sourceName,
      destination,
      modifiedAt: importedAt
    };
  }

  async function snapshotWorkspaceProjectToOutput(project, { targetName = "", targetRoot = "", timeoutMs = 120000 } = {}) {
    const sourcePath = String(project?.path || project?.destination || "").trim();
    const effectiveTargetName = String(targetName || project?.targetName || project?.name || project?.projectName || "").trim();
    const effectiveTargetRoot = String(targetRoot || "").trim();
    if (!sourcePath || !effectiveTargetName || !effectiveTargetRoot) {
      return null;
    }
    const targetPath = `${effectiveTargetRoot}/${effectiveTargetName}`;
    await callWorkspace("workspace:copy-project", { from: sourcePath, to: targetPath, timeoutMs: projectTimeout(timeoutMs) });
    return {
      name: effectiveTargetName,
      targetPath
    };
  }

  async function moveWorkspaceProjectToOutput(project, { targetName = "", targetRoot = "", timeoutMs = 120000 } = {}) {
    const sourcePath = String(project?.path || "").trim();
    const effectiveTargetName = String(targetName || project?.targetName || project?.name || "").trim();
    const effectiveTargetRoot = String(targetRoot || "").trim();
    if (!sourcePath || !effectiveTargetName || !effectiveTargetRoot) {
      return null;
    }
    const targetPath = `${effectiveTargetRoot}/${effectiveTargetName}`;
    await callWorkspace("workspace:move-project", { from: sourcePath, to: targetPath, timeoutMs: projectTimeout(timeoutMs) });
    return {
      name: effectiveTargetName,
      targetPath
    };
  }

  // Copies the workspace project back over its source in the input folder.
  async function syncWorkspaceProjectToRepositorySource(project, { sourceName = "", timeoutMs = 120000 } = {}) {
    const sourcePath = String(project?.path || "").trim();
    const effectiveSourceName = String(sourceName || project?.sourceName || "").trim();
    if (!sourcePath || !effectiveSourceName) {
      return null;
    }
    const targetPath = `${observerContainerInputRoot}/${effectiveSourceName}`;
    await callWorkspace("workspace:copy-project", { from: sourcePath, to: targetPath, timeoutMs: projectTimeout(timeoutMs) });
    return {
      sourceName: effectiveSourceName,
      targetPath
    };
  }

  return {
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
  };
}
