import test from "node:test";
import assert from "node:assert/strict";
import { createSandboxWorkspaceService } from "./sandbox-workspace-service.js";

const WS = "/home/nova/.observer-sandbox/workspace";
const INPUT = "/home/nova/observer-input";
const OUTPUT = "/home/nova/observer-output";

// Nova's project functions over the catalog workspace capabilities (stand-ins here; the
// catalog's Docker test runs the real ones).
function serviceWith(responses = {}) {
  const calls = [];
  const service = createSandboxWorkspaceService({
    observerContainerInputRoot: INPUT,
    observerContainerOutputRoot: OUTPUT,
    observerContainerWorkspaceRoot: WS,
    callWorkspace: async (name, args) => {
      calls.push([name, args]);
      const response = responses[name];
      return typeof response === "function" ? response(args) : response ?? {};
    }
  });
  return { service, calls };
}

test("listing discovers projects under the workspace and keeps Nova's fields", async () => {
  const { service, calls } = serviceWith({
    "workspace:list-projects": {
      available: true,
      projects: [
        { name: "repo", path: `${WS}/projects/repo`, modifiedAt: 5, explicitMarker: true, marker: ".observer-project.json", meta: {}, sourceName: "Repo", importedAt: 7 },
        { name: "story", path: `${WS}/projects/story`, modifiedAt: 6, explicitMarker: false, marker: "", meta: null, sourceName: "", importedAt: null }
      ]
    }
  });
  assert.deepEqual(await service.listContainerWorkspaceProjects(), [
    { name: "repo", path: `${WS}/projects/repo`, modifiedAt: 5, explicitMarker: true, sourceName: "Repo", importedAt: 7 },
    { name: "story", path: `${WS}/projects/story`, modifiedAt: 6, explicitMarker: false, sourceName: "", importedAt: null }
  ]);
  assert.deepEqual(calls, [["workspace:list-projects", { projectsRoot: `${WS}/projects`, discover: true }]]);
});

test("import moves the input folder into the workspace with Nova's marker", async () => {
  const { service, calls } = serviceWith();
  const imported = await service.importRepositoryProjectToWorkspace({ sourceName: "My Repo", targetName: "my-repo" });
  assert.equal(imported.destination, `${WS}/projects/my-repo`);
  assert.equal(imported.sourceName, "My Repo");
  const [name, args] = calls[0];
  assert.equal(name, "workspace:import-project");
  assert.equal(args.sourcePath, `${INPUT}/My Repo`);
  assert.equal(args.markerFile, ".observer-project.json");
  assert.deepEqual({ ...args.meta, importedAt: 0 }, { version: 1, projectName: "my-repo", sourceName: "My Repo", importedAt: 0 });
  assert.equal(await service.importRepositoryProjectToWorkspace({ sourceName: "x" }), null);
});

test("snapshot and sync copy, export moves, archive moves each project", async () => {
  const { service, calls } = serviceWith({
    "workspace:archive-project": ({ archiveRoot, name }) => ({ ok: true, archivedTo: `${archiveRoot}/${name}` })
  });
  const project = { name: "repo", path: `${WS}/projects/repo`, sourceName: "Repo" };
  assert.deepEqual(await service.snapshotWorkspaceProjectToOutput(project, { targetName: "snap", targetRoot: `${OUTPUT}/project-backups/repo` }),
    { name: "snap", targetPath: `${OUTPUT}/project-backups/repo/snap` });
  assert.deepEqual(await service.syncWorkspaceProjectToRepositorySource(project),
    { sourceName: "Repo", targetPath: `${INPUT}/Repo` });
  assert.deepEqual(await service.moveWorkspaceProjectToOutput(project, { targetName: "repo", targetRoot: `${OUTPUT}/projects-ready/t` }),
    { name: "repo", targetPath: `${OUTPUT}/projects-ready/t/repo` });
  assert.deepEqual(await service.archiveWorkspaceProjectsToOutput([project, { name: "", path: "x" }], { archiveRoot: `${OUTPUT}/workspace-archive/t` }),
    [{ name: "repo", targetPath: `${OUTPUT}/workspace-archive/t/repo` }]);
  assert.deepEqual(calls.map(([name, args]) => [name, args.from || args.projectPath, args.to || args.archiveRoot]), [
    ["workspace:copy-project", `${WS}/projects/repo`, `${OUTPUT}/project-backups/repo/snap`],
    ["workspace:copy-project", `${WS}/projects/repo`, `${INPUT}/Repo`],
    ["workspace:move-project", `${WS}/projects/repo`, `${OUTPUT}/projects-ready/t/repo`],
    ["workspace:archive-project", `${WS}/projects/repo`, `${OUTPUT}/workspace-archive/t`]
  ]);
  assert.equal(await service.snapshotWorkspaceProjectToOutput({ name: "repo" }, { targetRoot: OUTPUT }), null);
});

test("inspection is the catalog's project summary", async () => {
  const summary = { projectPath: `${WS}/projects/repo`, projectName: "repo", hasReadme: true, files: ["README.md"], directories: [] };
  const { service, calls } = serviceWith({ "workspace:summarize-project": summary });
  assert.deepEqual(await service.inspectWorkspaceProject({ name: "repo", path: `${WS}/projects/repo` }), summary);
  assert.equal(calls[0][1].projectName, "repo");
  assert.equal(await service.inspectWorkspaceProject({ name: "repo" }), null);
});
