import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { mock } from "node:test";
import { createDeletionProbe } from "./themes/t3code/server/deletionProbe.ts";
import { archives } from "./themes/t3code/client/archiveWindow.ts";

// Resolve the plugin's extensionless TS import in Node's native test runner.
const resolver = registerHooks({
  resolve(specifier, context, next) {
    return next(
      [
        "../shared/sessionGuard",
        "../shared/workspaceGuard",
        "../shared/inventory",
        "./sessionGuard",
        "./archiveWindow",
      ].includes(specifier)
        ? specifier + ".ts"
        : specifier,
      context,
    );
  },
});
const { tabArchive, archiveScope, archiveSession, archiveWorkspace, checkAvailable, deleteSession } =
  await import("./themes/t3code/client/archive.ts");
const { inspect, advance } = await import("./themes/t3code/server/cleanup.ts");
const { checkActiveIds } = await import("./themes/t3code/shared/inventory.ts");
resolver.deregister();

const workspace = {
  ref: { hostId: "home", id: "w" },
  title: null,
  path: "/project",
  worktree: true,
  sessionIds: ["s"],
};
const session = {
  ref: { hostId: "home", id: "s" },
  path: workspace.path,
  workspaceId: workspace.ref.id,
  updatedAt: "v1",
};
const ready = () => true;
const expired = () => {
  throw Error("deadline");
};
const idle = {
  id: session.ref.id,
  updatedAt: session.updatedAt,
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
      list: async () => ({
        entries: [{ agent: idle }],
        pageInfo: { hasMore: false, totalCount: 1 },
      }),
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

// The grace period must not issue a write. Stale buttons from another
// render must not cancel new work, and undo must never race a sent request.
mock.timers.enable({ apis: ["setTimeout", "Date"], now: 10000 });
try {
  const { api, calls } = fixture();
  const errors = [];
  const job = {
    key: "home/s",
    hostId: "home",
    workspaceId: "w",
    agentId: "s",
    label: "session",
    run: (valid) => archiveSession(api, session, valid),
    failed: (e) => errors.push(e.message),
  };
  const sibling = {
    ...job,
    key: "home/b",
    agentId: "b",
    run: async () => {
      calls.push("b");
    },
  };
  archives.enqueue(job);
  const first = archives.snapshot().pending;
  assert.throws(() => archives.enqueue(job), /待归档/);
  assert.throws(() => archives.enqueue({ ...job, agentId: undefined }), /待归档/);
  assert.throws(() => checkAvailable("home", "w"), /正在归档/);
  checkAvailable("other", "w");
  await assert.rejects(
    deleteSession(api, session, ready, async () => calls.push("delete")),
    /正在归档/,
  );
  mock.timers.tick(4900);
  archives.enqueue(sibling);
  archives.restore(first);
  assert.equal(archives.wasRestored(job), false);
  mock.timers.tick(4999);
  assert.equal(archives.snapshot().pending.length, 2);
  archives.restore(archives.snapshot().pending);
  assert.equal(archives.wasRestored(job), true);
  mock.timers.tick(5001);
  assert.deepEqual(calls, []);
  checkAvailable("home", "w");

  archives.enqueue(job);
  archives.enqueue(sibling);
  const batch = archives.snapshot().pending;
  mock.timers.tick(5000);
  archives.restore(batch);
  assert.equal(archives.wasRestored(job), false);
  assert.equal(archives.snapshot().sending.length, 2);
  assert.throws(() => archives.enqueue(job), /待归档/);
  await new Promise(setImmediate);
  assert.deepEqual(calls, [[], "b"]);
  assert.deepEqual(errors, []);
  checkAvailable("home", "w");

  archives.enqueue(job);
  archives.reset();
  mock.timers.tick(5000);
  archives.enqueue(job);
  mock.timers.setTime(Date.now() + 12000);
  mock.timers.tick(1);
  assert.match(errors[0], /超时/);
  checkAvailable("home", "w");
  archives.enqueue(job);
  mock.timers.tick(5000);
  archives.reset();
  await new Promise(setImmediate);
  assert.deepEqual(calls, [[], "b"], "unload also invalidates in-flight checks");
} finally {
  archives.reset();
  mock.timers.reset();
}

{
  const { api, group, calls } = fixture();
  const scope = archiveScope(api, workspace);
  await scope;
  const original = await group.refresh();
  group.refresh = async () => ({ ...original, title: "renamed" });
  await assert.rejects(archiveWorkspace(api, workspace, ready, scope), /名称/);
  group.refresh = async () => original;
  api.agents.list = async () => ({
    entries: [{ agent: { ...idle, updatedAt: "v2" } }],
    pageInfo: { hasMore: false },
  });
  await assert.rejects(archiveWorkspace(api, workspace, ready, scope), /已改变/);
  assert.deepEqual(calls, []);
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

{
  const { api, agent, calls } = fixture();
  agent.queue.list = async () => ({ held: true, items: [] });
  await assert.rejects(archiveWorkspace(api, workspace, ready), /队列/);
  agent.queue.list = async () => ({ held: false, items: ["draft"] });
  await assert.rejects(archiveWorkspace(api, workspace, ready), /队列/);
  api.agents.list = async () => ({
    entries: [{ agent: { ...idle, labels: { "paseo.parent-agent-id": "s" } } }],
    pageInfo: { hasMore: false },
  });
  await assert.rejects(archiveSession(api, session, ready), /子会话/);
  await assert.rejects(
    archiveWorkspace(api, { ...workspace, sessionIds: ["different"] }, ready),
    /变化/,
  );
  assert.deepEqual(calls, []);
}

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
  assert.deepEqual(deleted, [
    { hostId: "home", agentId: "s", workspaceId: "w", path: "/project", updatedAt: "v1" },
  ]);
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
  { updatedAt: "v2" },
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

// Simulate two pages and an archived conversation invisible to the sidebar.
// A step never selects an ID by directory, title, prefix, or array length.
const target = { hostId: "home", workspaceId: "w", path: workspace.path, worktree: true };
function batch() {
  const { agent, api, calls, group } = fixture();
  const records = [
    { ...idle, id: "b", updatedAt: "2", archivedAt: null },
    { ...idle, id: "a", updatedAt: "1", status: "closed", archivedAt: "1" },
  ];
  api.agents.list = async ({ filter, page }) => {
    assert.deepEqual(filter, {
      workspaceId: "w",
      includeArchived: true,
      includeInternal: true,
      includeBackground: true,
    });
    const index = Number(page.cursor ?? 0);
    const more = index + 1 < records.length;
    return {
      entries: records.slice(index, index + 1).map((agent) => ({ agent })),
      pageInfo: {
        nextCursor: more ? String(index + 1) : null,
        hasMore: more,
        totalCount: records.length,
      },
    };
  };
  const queued = new Set();
  api.agents.ref = (id) => ({
    ...agent,
    refresh: async () => ({ agent: records.find((r) => r.id === id) }),
    queue: {
      list: async () => {
        assert(!records.find((r) => r.id === id).archivedAt);
        return { held: false, items: queued.has(id) ? ["message"] : [] };
      },
    },
  });
  const remove = async (id) => {
    calls.push(id);
    const i = records.findIndex((r) => r.id === id);
    assert(i >= 0);
    records.splice(i, 1);
    return { deletedId: id };
  };
  return {
    api,
    records,
    calls,
    group,
    queued,
    remove,
    run: (plan, completed, checkTime = ready) =>
      advance({ target, plan, completed }, api, remove, checkTime),
  };
}

{
  const { api, run, calls } = batch();
  const plan = await inspect(target, api);
  checkActiveIds(["b"], plan.sessions);
  assert.throws(
    () => checkActiveIds(["b", "b"], [...plan.sessions, { id: "c", archivedAt: null }]),
    /变化/,
  );
  assert.throws(() => checkActiveIds(["other"], plan.sessions), /变化/);
  assert.throws(() => checkActiveIds(["a"], plan.sessions), /变化/);
  await assert.rejects(run(plan, 0, expired), /deadline/);
  await assert.rejects(advance({ target, plan, completed: 0 }, api, undefined, ready), /变化/);
  assert.deepEqual(calls, []);
  assert.deepEqual(
    plan.sessions.map((r) => r.id),
    ["a", "b"],
  );
  assert.deepEqual(await run(plan, 0), { kind: "deleted", deletedId: "a" });
  await assert.rejects(run(plan, 0), /变化/);
  await assert.rejects(run(plan, 1, expired), /deadline/);
  assert.deepEqual(calls, ["a"]);
  assert.deepEqual(await run(plan, 1), { kind: "deleted", deletedId: "b" });
  await assert.rejects(run(plan, 2, expired), /deadline/);
  assert.deepEqual(calls, ["a", "b"]);
  assert.deepEqual(await advance({ target, plan, completed: 2 }, api, undefined, ready), {
    kind: "archived",
    workspaceId: "w",
  });
  assert.deepEqual(calls, ["a", "b", []]);
}

for (const patch of [
  { id: "replacement" },
  { workspaceId: "neighbor" },
  { updatedAt: "new" },
  { archivedAt: "new" },
  { background: true },
  { internal: true },
  { status: "running" },
  { pendingPermissions: [{}] },
  { requiresAttention: true },
  { cwd: "/elsewhere" },
]) {
  const { api, records, calls, run } = batch();
  const plan = await inspect(target, api);
  Object.assign(records[0], patch);
  await assert.rejects(run(plan, 0));
  assert.deepEqual(calls, [], JSON.stringify(patch));
}
{
  const { api, run, queued, calls } = batch();
  const plan = await inspect(target, api);
  queued.add("b");
  await assert.rejects(run(plan, 0), /队列/);
  assert.deepEqual(calls, [], "a later queued session prevents even the first deletion");
  queued.clear();
  await run(plan, 0);
  await assert.rejects(
    advance(
      { target, plan, completed: 1 },
      api,
      async () => {
        throw Error("lost response");
      },
      ready,
    ),
    /lost response/,
  );
  await assert.rejects(run(plan, 2), /变化/);
  assert.deepEqual(calls, ["a"], "partial failure never archives");
}
{
  const { api, records, run, calls } = batch();
  const plan = await inspect(target, api);
  await run(plan, 0);
  await run(plan, 1);
  records.push({ ...idle, id: "added", updatedAt: "3" });
  await assert.rejects(run(plan, 2), /变化/);
  assert.deepEqual(calls, ["a", "b"], "an arrival stops the final archive");
}
{
  const { api, records, run, calls, group } = batch();
  await assert.rejects(inspect({ ...target, hostId: "another" }, api));
  records.length = 0;
  const plan = await inspect(target, api);
  group.archive = async (...args) => {
    calls.push(args);
    return { archivedAt: null, warnings: [{ code: "directory.not_empty" }] };
  };
  await assert.rejects(run(plan, 0), /托管目录/);
  assert.deepEqual(calls, [[]], "empty workspace only attempts ordinary archive");
}
{
  const { api, calls } = batch();
  const list = api.agents.list;
  api.agents.list = async (opts) => {
    const page = await list(opts);
    page.pageInfo.nextCursor = null;
    return page;
  };
  await assert.rejects(inspect(target, api), /变化/);
  assert.deepEqual(calls, []);
}

// Only an unmodified, unambiguous main agent tab on this installation can
// use Paseo's immediate close. It must never also issue an archive RPC.
{
  const { api, agent, calls } = fixture();
  let serverId = "home";
  api.hosts = { list: async () => ({ self: { serverId } }) };
  const tab = { id: "tab", paneId: "pane", panelId: "paseo/agent", params: { agentId: "s" } };
  let tabs = [tab];
  const layout = { workspaceId: "w", get: () => ({ tabs }), close: (id) => calls.push(id) };
  const submit = () => tabArchive(api, layout, session);
  assert.equal(tabArchive(api, layout, { ...session, child: true }), undefined);
  assert.equal(tabArchive(api, { ...layout, workspaceId: "other" }, session), undefined);
  for (const items of [[], [tab, tab], [{ ...tab, modified: true }], [{ ...tab, paneId: null }],
    [{ ...tab, params: { agentId: "b" } }], [{ ...tab, panelId: "paseo/file" }]]) {
    tabs = items;
    assert.equal(submit(), undefined);
  }
  tabs = [tab];
  const stale = submit();
  tabs = [{ ...tab, id: "new" }];
  await assert.rejects(stale(ready), /页签已改变/);
  tabs = [tab];
  const job = {
    key: "home/s", hostId: "home", workspaceId: "w", agentId: "s", label: "open",
    run: async () => calls.push("archive"),
    failed: (error) => calls.push(error.message),
  };
  serverId = "other";
  archives.enqueue(job, submit());
  await new Promise(setImmediate);
  assert.deepEqual(archives.snapshot().pending, [job]);
  archives.restore(archives.snapshot().pending);
  serverId = "home";
  archives.enqueue(job, submit());
  archives.reset();
  await new Promise(setImmediate);
  assert.deepEqual(calls, []);
  const refresh = agent.refresh;
  agent.refresh = async () => ({ agent: { ...idle, status: "running" } });
  await assert.rejects(submit()(ready), /空闲/);
  agent.refresh = refresh;
  archives.enqueue(job, submit());
  assert.throws(() => archives.enqueue(job, submit()), /待归档/);
  await new Promise(setImmediate);
  assert.deepEqual(calls, ["tab"]);
  assert.equal(archives.busy("home", "w"), false);
}

{
  let now = 0;
  let requests = 0;
  const probe = createDeletionProbe(async () => ++requests, () => now);
  const target = { hostId: "a", workspaceId: "w", agentId: "s" };
  probe.prepare(target);
  probe.prepare(target);
  assert.equal(await probe.take({ ...target, hostId: "b" }), 2);
  assert.equal(await probe.take({ ...target, workspaceId: "other" }), 3);
  assert.equal(await probe.take({ ...target, agentId: "other" }), 4);
  assert.equal(await probe.take(target), 1);
  assert.equal(await probe.take(target), 5);
  probe.prepare(target);
  now = 2000;
  assert.equal(await probe.take(target), 7);
  const failing = createDeletionProbe(async () => {
    if (++requests === 8) throw Error("offline");
    return requests;
  });
  failing.prepare(target);
  await new Promise(setImmediate);
  assert.equal(await failing.take(target), 9);
}
