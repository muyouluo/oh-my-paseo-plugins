// Paseo owns undo when a root tab closes. For SDK archive calls, hold writes
// locally so undo never races a daemon command or a lost response.
type Item = {
  key: string;
  hostId: string;
  workspaceId: string;
  agentId?: string;
  label: string;
  run: (valid: () => boolean) => Promise<void>;
  failed: (error: unknown) => void;
};
type State = { pending: readonly Item[]; sending: readonly Item[]; deadline: number };
const empty: State = { pending: [], sending: [], deadline: 0 };
const grace = 5000;

export function createArchiveWindow() {
  let state = empty;
  const restored = new WeakSet<Item>();
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function publish(next: State) {
    state = next;
    for (const listener of listeners) listener();
  }
  function busy(hostId: string, workspaceId: string) {
    const matches = (job: Item) => job.hostId === hostId && job.workspaceId === workspaceId;
    return state.pending.some(matches) || state.sending.some(matches);
  }

  async function send(items: readonly Item[]) {
    // Serial writes keep the sidebar responsive and avoid conflicting with
    // the workspace lock when several siblings were selected together.
    for (const job of items) {
      const valid = () => state.sending.includes(job);
      if (!valid()) continue;
      try {
        await job.run(valid);
      } catch (error) {
        if (valid()) job.failed(error);
      } finally {
        if (valid()) publish({ ...state, sending: state.sending.filter((item) => item !== job) });
      }
    }
  }

  // An open main tab has Paseo's own undo. Reserve it immediately, including
  // during identity checks. An unavailable layout falls back to local undo.
  async function submitTab(job: Item, submit: (valid: () => boolean) => Promise<boolean>) {
    const valid = () => state.sending.includes(job);
    publish({ ...state, sending: [...state.sending, job] });
    let fallback = false;
    try {
      fallback = !(await submit(valid));
    } catch (error) {
      if (valid()) job.failed(error);
    } finally {
      if (valid()) {
        const sending = state.sending.filter((item) => item !== job);
        if (fallback) schedule(job, sending);
        else publish({ ...state, sending });
      }
    }
  }

  function enqueue(job: Item, submit?: (valid: () => boolean) => Promise<boolean>) {
    const same = (item: Item) => job.hostId === item.hostId && job.workspaceId === item.workspaceId;
    if (
      state.sending.some(same) ||
      state.pending.some(
        (item) => same(item) && (!job.agentId || !item.agentId || item.agentId === job.agentId),
      )
    )
      throw new Error("这个工作区已有待归档操作，请先恢复或等归档完成");
    restored.delete(job);
    if (submit && job.agentId && !state.pending.some(same)) {
      void submitTab(job, submit);
      return;
    }
    schedule(job, state.sending);
  }

  function schedule(job: Item, sending: readonly Item[]) {
    clearTimeout(timer);
    const pending = [...state.pending, job];
    const deadline = Date.now() + grace;
    timer = setTimeout(() => {
      if (pending !== state.pending) return;
      // A suspended device must not submit an old batch on wake.
      if (Date.now() - deadline > grace) {
        restore(pending);
        job.failed(new Error("归档等待超时，已取消本次操作"));
        return;
      }
      publish({ pending: [], deadline: 0, sending: [...state.sending, ...pending] });
      void send(pending);
    }, grace);
    publish({ sending, pending, deadline });
  }

  function restore(items: readonly Item[]) {
    if (state.pending !== items || !items.length) return;
    for (const item of items) restored.add(item);
    clearTimeout(timer);
    publish({ ...state, pending: [], deadline: 0 });
  }

  return {
    enqueue,
    busy,
    restore,
    wasRestored: (item: Item) => restored.has(item),
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reset() {
      clearTimeout(timer);
      if (state !== empty) publish(empty);
    },
  };
}

export const archives = createArchiveWindow();
