import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Resolve the plugin's extensionless TS import in Node's native test runner.
const resolver = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === "../shared/sessionGuard" ? specifier + ".ts" : specifier, context);
  },
});
const { archiveSession, archiveWorkspace, deleteSession } =
  await import("./themes/t3code/client/archive.ts");
resolver.deregister();

const workspace = { ref: { hostId: "home", id: "w" }, path: "/project", worktree: true };
const session = {
  ref: { hostId: "home", id: "s" },
  path: workspace.path,
  workspaceId: workspace.ref.id,
};
const ready = () => true;
const idle = {
  id: session.ref.id,
  workspaceId: session.workspaceId,
  cwd: session.path,
  status: "idle",
  pendingPermissions: [],
  requiresAttention: false,
};

function fixture() {
  const calls = [];
  const archived = async (...args) => {
    calls.push(args);
    return { archivedAt: "2026-12-23" };
  };
  const agent = {
    address: { serverId: session.ref.hostId },
    refresh: async () => ({ agent: idle }),
    queue: { list: async () => ({ held: false, items: [] }) },
    backgroundWork: { list: async () => [] },
    archive: archived,
  };
  const group = {
    refresh: async () => ({
      id: workspace.ref.id,
      workspaceDirectory: workspace.path,
      workspaceKind: "worktree",
      status: "done",
    }),
    archive: archived,
  };
  const api = {
    agents: {
      ref: (id) => {
        assert.equal(id, session.ref.id);
        return agent;
      },
    },
    workspaces: {
      ref: (id) => {
        assert.equal(id, workspace.ref.id);
        return group;
      },
    },
  };
  return { api, agent, group, calls };
}

for (const status of ["idle", "closed"]) {
  const { api, agent, calls } = fixture();
  agent.refresh = async () => ({ agent: { ...idle, status } });
  await archiveSession(api, session, ready);
  assert.deepEqual(calls, [[]]);
}

const noInventory = async () => {
  throw new Error("Background work inventory is unavailable");
};

// The app renders normalized paths, while refresh returns the daemon's native spelling.
for (const [path, native] of [
  ["C:/Projects/Repo", "c:\\Projects\\Repo\\"],
  ["//host/share/Repo", "\\\\host\\share\\Repo"],
  ["C:/Projects/Repo", "\\\\?\\C:\\Projects\\Repo"],
]) {
  const { api, group, agent, calls } = fixture();
  const original = await group.refresh();
  group.refresh = async () => ({ ...original, workspaceDirectory: native });
  agent.refresh = async () => ({ agent: { ...idle, cwd: native } });
  await archiveWorkspace(api, { ...workspace, path }, ready);
  await archiveSession(api, { ...session, path }, ready);
  assert.deepEqual(calls, [[], []]);
}

{
  const { api, group, calls } = fixture();
  const original = await group.refresh();
  group.refresh = async () => ({ ...original, workspaceDirectory: "/Project" });
  await assert.rejects(archiveWorkspace(api, workspace, ready));
  assert.deepEqual(calls, []);
}

{
  const { api, agent, calls } = fixture();
  const deleted = [];
  const remove = async (input) => {
    deleted.push(input);
    return { deletedId: input.agentId };
  };
  await deleteSession(api, session, ready, remove);
  assert.deepEqual(deleted, [{ hostId: "home", agentId: "s", workspaceId: "w", path: "/project" }]);
  await assert.rejects(deleteSession(api, session, ready, async () => ({ deletedId: "wrong" })));
  await assert.rejects(deleteSession(api, session, () => false, remove));
  agent.queue.list = async () => ({ held: false, items: [{}] });
  await assert.rejects(deleteSession(api, session, ready, remove));
  assert.equal(deleted.length, 1);
  assert.deepEqual(calls, [], "delete never archives the session or workspace");
}
for (const status of ["closed", "idle"]) {
  for (const state of [{ waitingOn: 0 }, { backgroundWork: { count: 0 } }]) {
    const { api, agent, calls } = fixture();
    agent.refresh = async () => ({ agent: { ...idle, status, ...state } });
    agent.backgroundWork.list = noInventory;
    await archiveSession(api, session, ready);
    assert.deepEqual(calls, [[]]);
  }
}
for (const state of [
  {},
  { waitingOn: 1, backgroundWork: { count: 0 } },
  { waitingOn: 0, backgroundWork: { count: 1 } },
  { waitingOn: 0, localWaitingOn: 1 },
  { waitingOn: 0, status: "running" },
]) {
  const { api, agent, calls } = fixture();
  agent.refresh = async () => ({ agent: { ...idle, ...state } });
  agent.backgroundWork.list = noInventory;
  await assert.rejects(archiveSession(api, session, ready));
  assert.deepEqual(calls, []);
}
for (const source of ["backgroundWork", "queue"]) {
  const { api, agent, calls } = fixture();
  agent.refresh = async () => ({ agent: { ...idle, waitingOn: 0 } });
  agent.backgroundWork.list = noInventory;
  agent[source].list = async () => {
    throw new Error("offline");
  };
  await assert.rejects(archiveSession(api, session, ready), /无法确认/);
  assert.deepEqual(calls, []);
}

for (const change of [
  { id: "another" },
  { workspaceId: "another" },
  { cwd: "/other" },
  { archivedAt: "already" },
  { internal: true },
  { background: true },
  { status: "running" },
  { status: "initializing" },
  { status: "error" },
  { activeTurn: {} },
  { nextTurnPending: true },
  { requiresAttention: true },
  { attentionReason: "permission" },
  { pendingPermissions: [{}] },
  { backgroundWork: { count: 1 } },
  { waitingOn: 1 },
  { localWaitingOn: 1 },
]) {
  const { api, agent, calls } = fixture();
  agent.refresh = async () => ({ agent: { ...idle, ...change } });
  await assert.rejects(archiveSession(api, session, ready), Error, JSON.stringify(change));
  await assert.rejects(deleteSession(api, session, ready, async () => calls.push("delete")));
  assert.deepEqual(calls, []);
}

for (const setup of [
  (a) => {
    a.address.serverId = "other";
  },
  (a) => {
    a.refresh = async () => null;
  },
  (a) => {
    a.queue.list = async () => ({ held: true, items: [] });
  },
  (a) => {
    a.queue.list = async () => ({ held: false, items: [{}] });
  },
  (a) => {
    a.queue.list = async () => {
      throw new Error("offline");
    };
  },
  (a) => {
    a.backgroundWork.list = async () => [{}];
  },
  (a) => {
    a.backgroundWork.list = async () => {
      throw new Error("timeout");
    };
  },
]) {
  const { api, agent, calls } = fixture();
  setup(agent);
  await assert.rejects(archiveSession(api, session, ready));
  await assert.rejects(deleteSession(api, session, ready, async () => calls.push("delete")));
  assert.deepEqual(calls, []);
}

// A second entry point, workspace action, or virtualized remount must not
// submit another request. A row invalidated mid-refresh cancels the first.
{
  const { api, agent, calls } = fixture();
  let available = true;
  const request = Promise.withResolvers();
  agent.refresh = () => request.promise;
  const first = archiveSession(api, session, () => available);
  await assert.rejects(deleteSession(api, session, ready, async () => calls.push("delete")));
  await assert.rejects(archiveSession(api, session, ready), /正在归档/);
  await assert.rejects(archiveWorkspace(api, workspace, ready), /正在归档/);
  available = false;
  request.resolve({ agent: idle });
  await assert.rejects(first, /已取消/);
  assert.deepEqual(calls, []);
  await Promise.all([
    archiveSession(api, session, ready),
    assert.rejects(archiveSession(api, session, ready)),
  ]);
  assert.deepEqual(calls, [[]]);
}

{
  const { api, group, calls } = fixture();
  const original = await group.refresh();
  for (const change of [
    { id: "other" },
    { workspaceDirectory: "/other" },
    { workspaceKind: "directory" },
    { archivingAt: "already" },
    { status: "running" },
    { status: "needs_input" },
    { status: "waiting" },
    { setupStatus: "running" },
    { waitingOn: 2 },
  ]) {
    group.refresh = async () => ({ ...original, ...change });
    await assert.rejects(archiveWorkspace(api, workspace, ready));
  }
  group.refresh = async () => original;
  await assert.rejects(archiveWorkspace(api, workspace, () => false));
  assert.deepEqual(calls, []);
  await archiveWorkspace(api, workspace, ready);
  assert.deepEqual(calls, [[]]);
  group.archive = async () => ({ archivedAt: null, error: "archive failed" });
  await assert.rejects(archiveWorkspace(api, workspace, ready), /工作区未归档/);
  group.archive = async (...args) => {
    calls.push(args);
    return {
      archivedAt: null,
      warnings: [{ code: "worktree.uncommitted_changes", message: "blocked" }],
    };
  };
  await assert.rejects(archiveWorkspace(api, workspace, ready), /未提交/);
  assert.deepEqual(calls, [[], []], "never force or retry a warned workspace archive");
}
