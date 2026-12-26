import { fieldOutline, hint, menuKeys, navigateMenu } from "./web";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { View, Pressable, Text, type GestureResponderEvent } from "react-native";
import { DesktopMenu, type Anchor } from "./DesktopMenu";
import { Icon, Modal, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import {
  getPaseoClient,
  useAgent,
  usePaseo,
  useRpc,
  useWorkspaceLayout,
  useSettings,
  type WorkspaceRef,
  type ProjectRef,
  type AgentRef,
  type PluginSidebarViewProps,
} from "@getpaseo/plugin/client";
import { bookmarks } from "./Preferences";
import { activityTime, archiveBlockedReason } from "./status";
import { aliasKey, flip } from "./navigation";
import {
  archiveScope,
  tabArchive,
  archiveSession,
  archiveWorkspace,
  checkAvailable,
  deleteSession,
} from "./archive";
import { archives } from "./archiveWindow";
import { prepareRemoval, removeSession } from "../shared/deleteSession";
import { row, flex } from "./Changes";

type Common = {
  name: string;
  path: string;
  pinned: boolean;
  online: boolean;
  host: string;
};
export type WorkspaceTarget = Common & {
  ref: WorkspaceRef;
  title: string | null;
  archiveBlocked?: string;
  rename: () => void;
  remove?: () => Promise<void>;
  sessionIds: readonly string[];
  archived: () => void;
  cleanup: (name: string) => void;
  branch?: string | null;
  shared: boolean;
  worktree: boolean;
  count: number;
  visibleCount: number;
  diff: { additions: number; deletions: number } | null;
};
type SessionTarget = Common & {
  ref: AgentRef;
  alias: string;
  originalTitle: string;
  workspaceId: string;
  updatedAt: string;
  provider: string;
  lastActivity?: string;
  blockedReason: string | undefined;
  child: boolean;
};
type Target =
  | WorkspaceTarget
  | SessionTarget
  | (Common & { ref: ProjectRef; editIcon: () => void; create: () => void });
type Props = { view: Pick<PluginSidebarViewProps, "theme" | "layout">; target: Target };
type CommandEvent = {
  clientX?: number;
  clientY?: number;
  preventDefault(): void;
  stopPropagation(): void;
};
const labels = { agent: "会话", workspace: "工作区", project: "项目" };

export function useSessionInfo(ref: AgentRef | string) {
  return useAgent(ref, (a) => ({
    ref: a.ref,
    status: a.status,
    workspaceId: a.workspaceId,
    updatedAt: a.updatedAt,
    attentionReason: a.attentionReason,
    requiresAttention: a.requiresAttention,
    backgroundWork: a.backgroundWork,
    lastActivityAt: a.lastActivityAt,
    provider: a.provider,
    title: a.title || a.model || a.provider,
    alias: typeof a.metadata[aliasKey] === "string" ? a.metadata[aliasKey].trim() : "",
    cwd: a.cwd,
    child: !!a.parentAgentId,
    background: a.background,
  }));
}

export function sessionTarget(
  agent: NonNullable<ReturnType<typeof useSessionInfo>>,
  host: string,
  online: boolean,
  pinned: boolean,
  pending: boolean,
): SessionTarget {
  return {
    ref: agent.ref,
    name: agent.alias || agent.title,
    originalTitle: agent.title,
    path: agent.cwd,
    online,
    host,
    pinned,
    alias: agent.alias,
    workspaceId: agent.workspaceId,
    updatedAt: agent.updatedAt,
    provider: agent.provider,
    lastActivity: activityTime(agent.lastActivityAt),
    blockedReason: archiveBlockedReason(agent, online, pending),
    child: agent.child,
  };
}

function shortName(name: string) {
  const text = Array.from(name.trim().replace(/\s+/g, " "));
  return text.length > 18 ? text.slice(0, 18).join("") + "…" : text.join("");
}

function userError(error: unknown) {
  return error instanceof Error && /[\u3400-\u9fff]/.test(error.message)
    ? error.message
    : "主机未能确认操作结果，请检查连接和当前状态后再试";
}

// Prevent the second click of a double-click from archiving the next row
// after the first row disappears. A request in flight is guarded separately.
let lastArchiveAt = 0;
let lastShortcut: { x: number; y: number; at: number } | undefined;

// A row can slide under the stationary pointer before the second click.
// Ignore repeats at that point only. Other rows and keyboard input still work.
export function rowPress(open: () => void) {
  return ({ nativeEvent }: GestureResponderEvent) => {
    if (
      lastShortcut &&
      Date.now() - lastShortcut.at < 450 &&
      Math.abs(nativeEvent.pageX - lastShortcut.x) < 6 &&
      Math.abs(nativeEvent.pageY - lastShortcut.y) < 6
    )
      return;
    open();
  };
}

function useActions(target: Target) {
  const toast = useToast();
  const version = useRef(0);
  const armed = useRef<number | null>(null);
  const session = "alias" in target ? target : undefined;
  const workspace = "rename" in target ? target : undefined;
  const source = usePaseo();
  const layout = useWorkspaceLayout(session?.workspaceId ?? "");
  useLayoutEffect(() => {
    return () => {
      version.current++;
      armed.current = null;
    };
  }, [
    target.ref.key,
    target.path,
    target.online,
    session?.workspaceId,
    session?.blockedReason,
    workspace?.sessionIds.join(","),
    workspace?.worktree,
  ]);

  function archiveAgent(item: SessionTarget) {
    if (item.blockedReason) throw new Error(item.blockedReason);
    const { ref, workspaceId } = item;
    checkAvailable(ref.hostId, workspaceId, true);
    const label = item.host + " · " + shortName(item.name);
    archives.enqueue(
      {
        key: ref.key,
        hostId: ref.hostId,
        workspaceId,
        agentId: ref.id,
        label,
        run: (valid) => archiveSession(getPaseoClient(ref.hostId), item, valid),
        failed: (e) => toast.error(label + " · " + userError(e)),
      },
      tabArchive(source, layout, item),
    );
    lastArchiveAt = Date.now();
  }

  return { version, armed, archiveAgent, toast };
}

export function ActionRow({
  view,
  target,
  suspendHover = false,
  children,
}: Props & {
  suspendHover?: boolean;
  children: (onLongPress: (() => void) | undefined, hover: boolean) => ReactNode;
}) {
  const [hover, setHover] = useState(false);
  // A modal can consume the pointer-leave event for its opening row.
  useLayoutEffect(() => {
    if (suspendHover) setHover(false);
  }, [suspendHover]);
  const [anchor, show] = useState<Anchor | "sheet" | null>(null);
  const [touching, touch] = useState(false);
  const container = useRef<View>(null);
  const menuRef = useRef<View>(null);
  const { version, armed, archiveAgent, toast } = useActions(target);
  const desktop = view.layout.platform === "web" && !view.layout.compact;
  const tools = desktop && !touching && hover && !anchor;
  const session = "alias" in target ? target : undefined;
  const workspace = "rename" in target ? target : undefined;
  const c = view.theme.colors;
  function menu() {
    if (anchor) return;
    if (!desktop || touching) return show("sheet");
    const at = version.current;
    container.current?.measureInWindow((x, y, width) => {
      if (version.current === at) {
        show({ x: x + width - 28, y, menuRef });
      }
    });
  }
  function context(event: CommandEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (anchor) return;
    // A secondary click should open the menu at the pointer. Key events
    // (including Shift+F10) use the trailing edge of the row.
    if (desktop && !touching && event.clientX && event.clientY) {
      show({ x: event.clientX, y: event.clientY, menuRef });
    } else menu();
  }
  const events =
    view.layout.platform === "web"
      ? {
          onContextMenu: context,
          // Wide touch screens share the desktop layout. Enable long press
          // for the finger gesture only. Holding the mouse still opens a row.
          onTouchStartCapture: () => {
            setHover(false);
            touch(true);
          },
          onTouchCancelCapture: () => touch(false),
          // A touch browser may synthesize a click at the release point,
          // now over the sheet. Consume just the gesture that opened it.
          onTouchEndCapture: (event: { preventDefault(): void }) => {
            if (anchor) event.preventDefault();
            touch(false);
          },
          onKeyDownCapture: (event: CommandEvent & { key: string; shiftKey: boolean }) => {
            // The modal takes focus asynchronously. A fast End or arrow
            // key can still land on the trigger and scroll the list behind it.
            if (anchor && anchor !== "sheet") navigateMenu(event, menuRef.current);
            if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
              context(event);
          },
          // Closing a sheet can restore both focus and pointer-enter events
          // on different rows. Only a real mouse move reveals a shortcut.
          onPointerMove: (e: { nativeEvent: { pointerType?: string } }) => {
            if (!hover && !suspendHover && e.nativeEvent.pointerType === "mouse") setHover(true);
          },
          onPointerCancel: () => {
            setHover(false);
            armed.current = null;
          },
          onPointerLeave: () => {
            setHover(false);
            armed.current = null;
          },
        }
      : {};

  function quick(item: SessionTarget, { nativeEvent }: GestureResponderEvent) {
    const pressed = armed.current;
    armed.current = null;
    if (!tools || pressed !== version.current || Date.now() - lastArchiveAt < 450) return;
    if (nativeEvent.pageX && nativeEvent.pageY) {
      lastShortcut = { x: nativeEvent.pageX, y: nativeEvent.pageY, at: Date.now() };
    }
    try {
      archiveAgent(item);
    } catch (error) {
      toast.error(userError(error));
    }
  }

  function quickArchive(item: SessionTarget) {
    const label = "归档会话 · " + item.name + " · " + item.host;
    return (
      <View style={{ position: "absolute", right: 0, width: 28, height: 28 }}>
        <Pressable
          ref={hint(label)}
          testID="t3-archive-agent"
          accessibilityRole="button"
          accessibilityLabel={label}
          onPressIn={() => {
            if (tools) armed.current = version.current;
          }}
          onPress={(event) => {
            event.stopPropagation();
            quick(item, event);
          }}
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 7,
            backgroundColor: pressed || hovered ? c.surface2 : "transparent",
          })}
        >
          <Icon name="Archive" color={c.foregroundMuted} size={15} />
        </Pressable>
      </View>
    );
  }

  return (
    <>
      <View ref={container} {...events} style={[row, { gap: 0 }]}>
        {children(!desktop || touching ? menu : undefined, tools)}
        {tools && session && !session.blockedReason ? quickArchive(session) : null}
      </View>
      {anchor ? (
        <Options
          key={JSON.stringify([
            target.ref.key,
            target.path,
            session?.workspaceId,
            workspace?.worktree,
            workspace?.sessionIds,
          ])}
          view={view}
          target={target}
          anchor={anchor === "sheet" ? null : anchor}
          close={() => {
            show(null);
            setHover(false);
          }}
        />
      ) : null}
    </>
  );
}

export function Options({
  view,
  target,
  anchor,
  close,
  header = false,
}: Props & {
  anchor: Anchor | null;
  close: () => void;
  header?: boolean;
}) {
  const { version, archiveAgent, toast } = useActions(target);
  const pins = useSettings(bookmarks);
  const prepare = useRpc(prepareRemoval);
  const remove = useRpc(removeSession);
  const api = usePaseo();
  const session = "alias" in target ? target : undefined;
  const group = "rename" in target ? target : undefined;
  const removeRow = group?.remove;
  const { online, host } = target;
  const c = view.theme.colors;
  const sm = view.theme.fontSize?.sm ?? 12;
  const base = view.theme.fontSize?.base ?? 14;
  const [page, go] = useState<"actions" | "delete" | "alias">("actions");
  // A host filter never changes the installation that receives the RPC.
  const [source, setSource] = useState<string | null>();
  useEffect(() => {
    if (target.ref.kind === "project") return;
    let active = true;
    void api.hosts.list().then(
      ({ self }) => {
        if (active) setSource(self.serverId);
      },
      () => {
        if (active) setSource(null);
      },
    );
    return () => {
      active = false;
    };
  }, [api, target.ref.kind]);
  const local = source === target.ref.hostId;
  const [deleteVersion, reviewVersion] = useState<string>();
  const [ready, allowConfirm] = useState(false);
  useEffect(() => {
    if (page !== "delete") return;
    // A double tap on the menu entry must not also activate its confirmation.
    const timer = setTimeout(() => allowConfirm(true), 400);
    return () => clearTimeout(timer);
  }, [page]);
  const [name, input] = useState(session?.alias ?? "");
  const [editingAlias, focusAlias] = useState(false);
  const [expanded, expand] = useState(false);
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  function dismiss() {
    if (!working.current) close();
  }
  async function perform(fn: (release: (label: string) => void) => Promise<unknown>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    fail("");
    // Once a checked deletion is submitted we may leave the menu. Never
    // close a different menu the user has opened while the RPC was running.
    let released = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await fn((label) => {
        released = label;
        close();
        timer = setTimeout(
          () => toast.show(label + " · 正在删除会话…", { durationMs: 1500 }),
          1200,
        );
      });
      if (!released) close();
    } catch (e) {
      if (released) toast.error(released + " · " + userError(e));
      else fail(userError(e));
    } finally {
      clearTimeout(timer);
      working.current = false;
      setBusy(false);
    }
  }
  function action(
    label: string,
    icon: string,
    fn: () => void,
    disabled = false,
    danger = false,
    accessibleLabel = label,
  ) {
    const color = danger ? c.statusDanger : c.foreground;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibleLabel}
        accessibilityState={{ disabled: disabled || busy }}
        disabled={disabled || busy}
        onPress={(event) => {
          event.stopPropagation();
          fn();
        }}
        style={({
          pressed,
          hovered,
          focused,
        }: {
          pressed: boolean;
          hovered?: boolean;
          focused?: boolean;
        }) => [
          row,
          {
            opacity: disabled || busy ? 0.45 : 1,
            minHeight: wide ? 34 : 46,
            paddingHorizontal: 10,
            borderRadius: 7,
            backgroundColor: pressed || hovered || focused ? c.surface2 : "transparent",
          },
        ]}
      >
        <Icon name={icon} size={16} color={danger ? color : c.foregroundMuted} />
        <Text style={[flex, { color, fontSize: base }]}>{label}</Text>
      </Pressable>
    );
  }
  function pin(item: Target) {
    const { ref, pinned } = item;
    const label =
      (pinned ? "取消置顶" : "置顶") +
      labels[ref.kind] +
      (ref.kind === "workspace" ? "" : "（本设备）");
    return action(
      label,
      pinned ? "PinOff" : "Pin",
      () =>
        void perform(async () => {
          if (ref.kind === "workspace") {
            await getPaseoClient(ref.hostId).workspaces.ref(ref.id).setPinned(!pinned);
          } else {
            if (pins.status !== "ready" || pins.saving) throw new Error("暂时无法读取置顶设置");
            const field = ref.kind === "project" ? "projects" : "agents";
            if (
              !(await pins.save(
                { ...pins.values, [field]: flip(pins.values[field], ref.key) },
                pins.revision,
              ))
            ) {
              await pins.reload();
              throw new Error("置顶状态发生变化，请重试");
            }
          }
          toast.show(pinned ? "已取消置顶" : "已置顶");
        }),
      ref.kind === "workspace" ? !online : pins.status !== "ready",
    );
  }
  const [initialAlias] = useState(session?.alias);
  const changedAlias = !!session && initialAlias !== session.alias;
  function saveAlias() {
    if (!session || !online || busy || changedAlias) return;
    if (session.alias === name.trim()) return close();
    void perform(() =>
      getPaseoClient(session.ref.hostId)
        .agents.ref(session.ref.id)
        .setMetadata({ [aliasKey]: name.trim() || null }),
    );
  }
  function schedule(item: SessionTarget | WorkspaceTarget) {
    try {
      if ("alias" in item) archiveAgent(item);
      else {
        if (item.archiveBlocked) throw new Error(item.archiveBlocked);
        const { ref } = item;
        checkAvailable(ref.hostId, ref.id);
        const scope = archiveScope(getPaseoClient(ref.hostId), item);
        const label = item.host + " · " + shortName(item.name);
        archives.enqueue({
          key: ref.key,
          hostId: ref.hostId,
          workspaceId: ref.id,
          label,
          run: async (valid) => {
            await archiveWorkspace(getPaseoClient(ref.hostId), item, valid, scope);
            if (valid()) item.archived();
          },
          failed: (e) => toast.error(label + " · " + userError(e)),
        });
        lastArchiveAt = Date.now();
      }
      close();
    } catch (e) {
      fail(userError(e));
    }
  }
  const deleting = page === "delete" ? session : undefined;
  const actions = page === "actions";
  const wide = !!anchor || (header && !view.layout.compact && view.layout.platform === "web");
  const full = !!deleting || expanded;
  const diff = group?.diff;
  const title = target.name;
  const summary = [
    host,
    !online && "离线",
    session?.provider,
    group?.count ? group.count + " 个会话" : null,
    group?.shared && "共享目录",
    group?.worktree && "Worktree",
    group?.branch,
  ]
    .filter(Boolean)
    .join(" · ");
  const divider = (
    <View
      style={{ height: 1, marginVertical: 4, marginHorizontal: 6, backgroundColor: c.border }}
    />
  );
  const content = (
    <>
      <View style={{ paddingHorizontal: 10, paddingVertical: 5, gap: 4 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={expanded ? "收起目录详情" : "展开目录详情"}
          accessibilityState={{ expanded: full, disabled: !actions }}
          disabled={!actions}
          testID="t3-menu-path"
          onPress={() => expand(!expanded)}
          style={[row, { minHeight: wide ? 36 : 44 }]}
        >
          <View style={[flex, { gap: 3 }]}>
            <View style={row}>
              <Text
                numberOfLines={full ? undefined : 1}
                style={[flex, { color: c.foreground, fontWeight: "600", fontSize: base }]}
              >
                {title}
              </Text>
              {online && diff && diff.additions + diff.deletions > 0 ? (
                <View style={[row, { gap: 4 }]} accessibilityLabel="目录改动">
                  <Text style={{ color: c.statusSuccess, fontSize: sm }}>+{diff.additions}</Text>
                  <Text style={{ color: c.statusDanger, fontSize: sm }}>−{diff.deletions}</Text>
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={full ? undefined : 1}
              style={{ color: c.foregroundMuted, fontSize: sm }}
            >
              {summary}
            </Text>
          </View>
          {actions ? (
            <Icon
              name={expanded ? "ChevronUp" : "ChevronDown"}
              size={14}
              color={c.foregroundMuted}
            />
          ) : null}
        </Pressable>
        {full ? (
          <Text selectable style={{ color: c.foregroundMuted, fontSize: sm }}>
            {[
              session && title !== session.originalTitle && session.originalTitle,
              session?.lastActivity,
              target.path,
            ]
              .filter(Boolean)
              .join("\n")}
          </Text>
        ) : null}
        {online && session?.blockedReason && page !== "alias" ? (
          <Text style={{ color: c.statusWarning, fontSize: sm }}>{session.blockedReason}</Text>
        ) : null}
        {group?.archiveBlocked && actions ? (
          <Text style={{ color: c.statusWarning, fontSize: sm }}>{group.archiveBlocked}</Text>
        ) : group && actions && online ? (
          <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
            {group.count ? "归档全部会话并关闭终端。" : "归档会关闭终端。"}
            {group.count > group.visibleCount
              ? "含筛选隐藏的 " + (group.count - group.visibleCount) + " 个。"
              : ""}
            {group.worktree
              ? "若无其他工作区使用，托管工作树可能被删除。"
              : "若无其他工作区使用，托管目录可能被删除。"}
          </Text>
        ) : null}
        {online && actions && (session || group) && source !== undefined && !local ? (
          <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
            {source === null
              ? "无法确认插件所在主机，暂不能删除。"
              : "永久删除需由「" +
                host +
                "」上的插件执行。" +
                (session ? "请打开会话，使用顶部会话菜单。" : "请在仅连接该主机的客户端操作。")}
          </Text>
        ) : null}
      </View>
      {divider}
      {actions ? (
        <>
          {session ? (
            <>
              {pin(session)}
              {action("设置别名", "Pencil", () => go("alias"), !online)}
              {action(
                "归档会话",
                "Archive",
                () => schedule(session),
                !online || !!session.blockedReason,
              )}
              {action(
                "删除会话",
                "Trash2",
                () => {
                  reviewVersion(session.updatedAt);
                  go("delete");
                  // A missing or older server can always perform the full check at confirmation.
                  void prepare({
                    hostId: session.ref.hostId,
                    workspaceId: session.workspaceId,
                    agentId: session.ref.id,
                  }).catch(() => {});
                },
                !online || !local || !!session.blockedReason,
                true,
              )}
            </>
          ) : null}
          {group ? (
            <>
              {pin(group)}
              {action(
                "重命名工作区",
                "Pencil",
                () => {
                  close();
                  group.rename();
                },
                !online,
              )}
              {removeRow ? action("从侧栏移除", "EyeOff", () => void perform(removeRow)) : null}
              {action(
                "归档工作区",
                "Archive",
                () => schedule(group),
                !online || !!group.archiveBlocked,
              )}
              {action(
                "删除工作区",
                "Trash2",
                () => {
                  try {
                    checkAvailable(group.ref.hostId, group.ref.id);
                    close();
                    group.cleanup(group.name);
                  } catch (e) {
                    fail(userError(e));
                  }
                },
                !online || !local,
                true,
              )}
            </>
          ) : null}
          {"editIcon" in target ? (
            <>
              {action(
                "新建工作区",
                "Plus",
                () => {
                  close();
                  target.create();
                },
                !online,
              )}
              {pin(target)}
              {action("更换图标", "Palette", () => {
                close();
                target.editIcon();
              })}
            </>
          ) : null}
        </>
      ) : deleting ? (
        <>
          <Text style={{ color: c.statusDanger, fontSize: base, padding: 10 }}>
            永久删除此会话及其 Paseo 历史，所有设备同步，无法恢复。请勿同时在其他设备继续此会话。
          </Text>
          {deleteVersion !== deleting.updatedAt ? (
            <Text
              accessibilityRole="alert"
              style={{ color: c.statusWarning, padding: 8, fontSize: sm }}
            >
              会话已更新，请重新选择。
            </Text>
          ) : null}
          {action(
            busy ? "正在核对并永久删除…" : "确认永久删除",
            "Trash2",
            () =>
              void perform(async (release) => {
                const at = version.current;
                if (deleting.blockedReason) throw new Error(deleting.blockedReason);
                const label = deleting.host + " · " + shortName(deleting.name);
                await deleteSession(
                  getPaseoClient(deleting.ref.hostId),
                  deleting,
                  () => version.current === at,
                  (input) => {
                    const result = remove(input);
                    release(label);
                    return result;
                  },
                );
                toast.show(deleting.host + " · 已删除会话「" + shortName(deleting.name) + "」");
              }),
            !online ||
              !local ||
              !ready ||
              deleteVersion !== deleting.updatedAt ||
              !!deleting.blockedReason,
            true,
            "确认永久删除会话 · " + host + " · " + deleting.name,
          )}
        </>
      ) : session ? (
        <>
          <Text style={{ color: c.foregroundMuted, fontSize: sm, padding: 8 }}>
            {changedAlias ? "别名已在别处修改，请重新打开。" : "仅修改显示名称，留空恢复原名。"}
          </Text>
          <TextInput
            accessibilityLabel="会话别名"
            value={name}
            onSubmitEditing={saveAlias}
            returnKeyType="done"
            selectTextOnFocus
            placeholder={session.originalTitle}
            placeholderTextColor={c.foregroundMuted}
            onChangeText={input}
            onFocus={() => focusAlias(true)}
            onBlur={() => focusAlias(false)}
            autoFocus
            maxLength={128}
            editable={online && !busy && !changedAlias}
            style={{
              ...fieldOutline,
              fontSize: base,
              color: c.foreground,
              borderColor: editingAlias ? c.accent : c.border,
              borderWidth: 1,
              padding: 10,
              borderRadius: 8,
              minHeight: 44,
            }}
          />
          {action("保存别名", "Check", saveAlias, !online || changedAlias)}
        </>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={{ color: c.statusDanger, padding: 8, fontSize: sm }}>
          {error}
        </Text>
      ) : null}
      {!actions || !wide ? action("取消", "X", dismiss) : null}
    </>
  );
  if (header)
    return (
      <View {...menuKeys} style={{ flexShrink: 1, minHeight: 0, width: wide ? 300 : "100%" }}>
        <ScrollView
          style={{ flexGrow: 0 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 8, gap: 2 }}
        >
          {content}
          {actions && session && !session.child ? (
            <Text style={{ color: c.foregroundMuted, fontSize: sm, padding: 10 }}>
              页签「×」归档会话，可从「已归档」恢复。
            </Text>
          ) : null}
        </ScrollView>
      </View>
    );
  return anchor ? (
    <DesktopMenu view={view} anchor={anchor} close={dismiss}>
      {content}
    </DesktopMenu>
  ) : (
    <Modal
      open
      title={
        deleting ? "删除会话" : page === "alias" ? "设置别名" : labels[target.ref.kind] + "操作"
      }
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
    >
      <Modal.Content contentContainerStyle={{ padding: 12, gap: 3 }}>{content}</Modal.Content>
    </Modal>
  );
}
