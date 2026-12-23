import { hint } from "./web";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { View, Pressable, Text, Modal as NativeModal, useWindowDimensions } from "react-native";
import { Icon, Modal, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import {
  getPaseoClient,
  useAgent,
  useSettings,
  type WorkspaceRef,
  type ProjectRef,
  type AgentRef,
  type PluginSidebarViewProps,
} from "@getpaseo/plugin/client";
import { bookmarks } from "./Preferences";
import { aliasKey, flip } from "./navigation";
import { archiveSession, archiveWorkspace } from "./archive";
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
  rename: () => void;
  branch?: string | null;
  shared: boolean;
  worktree: boolean;
  count: number;
  diff: { additions: number; deletions: number } | null;
};
type SessionTarget = Common & {
  ref: AgentRef;
  alias: string;
  originalTitle: string;
  workspaceId: string;
  quickArchive: boolean;
  workspace?: WorkspaceTarget;
};
type Target =
  | WorkspaceTarget
  | SessionTarget
  | (Common & { ref: ProjectRef; editIcon: () => void });
type Props = { view: PluginSidebarViewProps; target: Target };
type Anchor = { x: number; y: number };
type CommandEvent = { preventDefault(): void; stopPropagation(): void };
const labels = { agent: "会话", workspace: "工作区", project: "项目" };

function workspaceOf(target: Target) {
  return "rename" in target ? target : "alias" in target ? target.workspace : undefined;
}

function userError(error: unknown) {
  return error instanceof Error && /[\u3400-\u9fff]/.test(error.message)
    ? error.message
    : "主机未能确认操作结果，请检查连接和当前状态后再试";
}

// Prevent the second click of a double-click from archiving the next row
// after the first row disappears. A request in flight is guarded separately.
let lastArchiveAt = 0;

export function ActionRow({
  view,
  target,
  children,
}: Props & { children: (open: () => void, hover: boolean) => ReactNode }) {
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [anchor, show] = useState<Anchor | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const container = useRef<View>(null);
  const version = useRef(0);
  const armed = useRef<number | null>(null);
  const pointerDown = useRef(false);
  const refocusing = useRef<boolean | null>(null);
  const desktop = view.layout.platform === "web" && !view.layout.compact;
  const tools = !desktop || hover || focused || busy || !!anchor;
  const session = "alias" in target ? target : undefined;
  const workspace = workspaceOf(target);
  const c = view.theme.colors;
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
    session?.quickArchive,
    workspace?.ref.key,
    workspace?.count,
    workspace?.worktree,
  ]);

  function menu() {
    if (busy || anchor) return;
    if (!desktop) return show({ x: 0, y: 0 });
    const at = version.current;
    container.current?.measureInWindow((x, y, width) => {
      if (version.current === at) {
        refocusing.current = focused;
        show({ x: x + width - 52, y });
      }
    });
  }
  function context(event: CommandEvent) {
    event.preventDefault();
    event.stopPropagation();
    menu();
  }
  const events =
    view.layout.platform === "web"
      ? {
          onContextMenu: context,
          onKeyDownCapture: (event: CommandEvent & { key: string; shiftKey: boolean }) => {
            setFocused(true);
            if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
              context(event);
          },
          // Mouse focus stays on the selected button after the pointer leaves.
          // Keep its controls visible only for keyboard traversal.
          onPointerDown: () => {
            pointerDown.current = true;
            setFocused(false);
          },
          onPointerUp: () => {
            pointerDown.current = false;
          },
          onPointerCancel: () => {
            pointerDown.current = false;
            armed.current = null;
          },
          onFocus: () => {
            setFocused(refocusing.current ?? !pointerDown.current);
            refocusing.current = null;
          },
          onBlur: () => setFocused(false),
          onPointerEnter: () => setHover(true),
          onPointerLeave: () => {
            pointerDown.current = false;
            setHover(false);
            armed.current = null;
          },
        }
      : {};

  async function archiveAgent(item: SessionTarget) {
    const at = version.current;
    if (!item.online || !item.quickArchive) throw new Error("请先确认会话已读、空闲且在线");
    await archiveSession(getPaseoClient(item.ref.hostId), item, () => at === version.current);
    lastArchiveAt = Date.now();
    toast.show("会话已归档，可在命令中心的已归档列表中恢复");
  }

  async function quick(item: SessionTarget) {
    const pressed = armed.current;
    armed.current = null;
    if (busy || !tools || pressed !== version.current || Date.now() - lastArchiveAt < 450) return;
    setBusy(true);
    try {
      await archiveAgent(item);
    } catch (error) {
      toast.error(userError(error));
    } finally {
      setBusy(false);
    }
  }

  const size = desktop ? 28 : 44;
  function control(archive: boolean, item?: SessionTarget) {
    const disabled = busy || (archive && (!item?.online || !item.quickArchive));
    const label = archive
      ? "归档会话 · " + target.name + " · " + target.host
      : target.name + " 的操作";
    // Desktop keeps the primary action on the outer edge. Touch layouts
    // always show the menu there, even next to a project creation button.
    const right = desktop && !archive ? size : 0;
    return (
      <View
        pointerEvents={tools ? "auto" : "none"}
        style={{ position: "absolute", right, width: size, height: size, opacity: tools ? 1 : 0 }}
      >
        <Pressable
          ref={hint(archive ? (disabled ? "请先检查会话状态" : "归档会话") : "更多操作")}
          testID={archive ? "t3-archive-agent" : "t3-more-" + target.ref.kind}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPressIn={() => {
            if (archive && tools) armed.current = version.current;
          }}
          onPress={(event) => {
            event.stopPropagation();
            if (item) void quick(item);
            else menu();
          }}
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 7,
            backgroundColor: pressed || hovered ? c.surface2 : "transparent",
            opacity: disabled && !busy ? 0.35 : 1,
          })}
        >
          <Icon
            name={archive ? (busy ? "Loader" : "Archive") : "Ellipsis"}
            color={c.foregroundMuted}
            size={desktop ? 15 : 17}
          />
        </Pressable>
      </View>
    );
  }

  return (
    <>
      <View ref={container} {...events} style={[row, { gap: 0 }]}>
        {children(menu, desktop && tools)}
        {control(false)}
        {desktop && session ? control(true, session) : null}
      </View>
      {anchor ? (
        <Options
          key={JSON.stringify([target.ref.key, workspace?.ref.key, workspace?.count])}
          view={view}
          target={target}
          anchor={desktop ? anchor : null}
          archiveAgent={archiveAgent}
          archiveGroup={async (group) => {
            const at = version.current;
            await archiveWorkspace(
              getPaseoClient(group.ref.hostId),
              group,
              () => version.current === at,
            );
            toast.show("工作区已归档");
          }}
          close={() => {
            show(null);
            setHover(false);
          }}
        />
      ) : null}
    </>
  );
}

// The sidebar view has no SDK popover anchor. React Native's transparent modal
// supplies focus trapping, focus return and Escape without reaching into the DOM.
function DesktopMenu({
  view,
  anchor,
  close,
  children,
}: {
  view: PluginSidebarViewProps;
  anchor: Anchor;
  close: () => void;
  children: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const [measured, measure] = useState(0);
  const c = view.theme.colors;
  const menuWidth = Math.min(278, width - 20);
  const maxHeight = Math.max(80, height - 20);
  const left = Math.max(10, Math.min(width - menuWidth - 10, anchor.x));
  const top = Math.max(10, Math.min(height - measured - 10, anchor.y - 6));
  return (
    <NativeModal transparent visible onRequestClose={close} animationType="none">
      <View style={flex} {...{ onContextMenu: (e: CommandEvent) => e.preventDefault() }}>
        <View
          testID="t3-dismiss-menu"
          style={flex}
          onStartShouldSetResponder={() => true}
          onResponderRelease={close}
        />
        <View
          testID="t3-context-menu"
          onLayout={(event) => measure(event.nativeEvent.layout.height)}
          style={{
            position: "absolute",
            left,
            top,
            width: menuWidth,
            maxHeight,
            opacity: measured ? 1 : 0,
            borderWidth: 1,
            borderColor: c.border,
            borderRadius: 12,
            backgroundColor: c.surface1,
            shadowColor: c.surface0,
            shadowOpacity: 0.28,
            shadowOffset: { width: 0, height: 6 },
            shadowRadius: 18,
          }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ flexGrow: 0, borderRadius: 12 }}
            contentContainerStyle={{ padding: 6, gap: 2 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </NativeModal>
  );
}

function SessionInfo({ view, item }: { view: PluginSidebarViewProps; item: SessionTarget }) {
  const agent = useAgent(item.ref, (a) => ({
    provider: a.provider,
    status: a.status,
    pending: a.attentionReason === "permission",
    unread: a.requiresAttention,
    waiting: a.backgroundWork.count > 0,
  }));
  if (!agent) return null;
  const c = view.theme.colors;
  const blocked =
    !item.online || item.quickArchive
      ? null
      : agent.pending
        ? "请先处理审批请求"
        : agent.status === "running" || agent.status === "initializing"
          ? "运行结束后可归档"
          : agent.waiting
            ? "后台任务结束后可归档"
            : agent.unread
              ? "请先查看未读消息或错误"
              : agent.status !== "idle" && agent.status !== "closed"
                ? "会话空闲后可归档"
                : "请先处理工作区的输入请求";
  return (
    <Text>
      {" · " + agent.provider}
      {blocked ? (
        <Text style={{ fontSize: view.theme.fontSize?.sm ?? 12, color: c.statusWarning }}>
          {" · " + blocked}
        </Text>
      ) : null}
    </Text>
  );
}

// React Native Web only implements trailing ellipsis. Preserve the drive or
// root folder and the end of the directory on every platform.
function shortPath(path: string) {
  const chars = Array.from(path);
  return chars.length <= 28 ? path : chars.slice(0, 7).join("") + "…" + chars.slice(-18).join("");
}

function Options({
  view,
  target,
  anchor,
  close,
  archiveAgent,
  archiveGroup,
}: Props & {
  anchor: Anchor | null;
  close: () => void;
  archiveAgent: (item: SessionTarget) => Promise<void>;
  archiveGroup: (item: WorkspaceTarget) => Promise<void>;
}) {
  const pins = useSettings(bookmarks);
  const session = "alias" in target ? target : undefined;
  const group = workspaceOf(target);
  const { online, host } = target;
  const c = view.theme.colors;
  const sm = view.theme.fontSize?.sm ?? 12;
  const base = view.theme.fontSize?.base ?? 14;
  const toast = useToast();
  const [page, go] = useState<"actions" | "archive" | "alias">("actions");
  const [name, input] = useState(session?.alias ?? "");
  const [expanded, expand] = useState(false);
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  function dismiss() {
    if (!working.current) close();
  }
  async function perform(fn: () => Promise<unknown>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    fail("");
    try {
      await fn();
      close();
    } catch (e) {
      fail(userError(e));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  function action(label: string, icon: string, fn: () => void, disabled = false, danger = false) {
    const color = danger ? c.statusDanger : c.foreground;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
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
            minHeight: anchor ? 34 : 46,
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
  const confirm = page === "archive" ? group : undefined;
  const detail = confirm ?? target;
  const full = !!confirm || expanded;
  const diff = group?.diff;
  const title = (!confirm && session?.alias) || detail.name;
  const divider = (
    <View
      style={{ height: 1, marginVertical: 4, marginHorizontal: 6, backgroundColor: c.border }}
    />
  );
  const content = (
    <>
      <View style={{ gap: 3, paddingHorizontal: 10, paddingVertical: 6 }}>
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
        {full && session && !confirm && title !== session.originalTitle ? (
          <Text style={{ color: c.foregroundMuted, fontSize: sm }}>{session.originalTitle}</Text>
        ) : null}
        <Text
          numberOfLines={full || (session && !session.quickArchive) ? undefined : 1}
          style={{ color: c.foregroundMuted, fontSize: sm }}
        >
          {host}
          {online ? "" : " · 离线"}
          {session && !confirm ? <SessionInfo view={view} item={session} /> : null}
          {group?.shared ? " · 共享目录" : null}
          {group?.worktree ? " · Worktree" : null}
          {group?.branch ? " · " + group.branch : null}
        </Text>
        {confirm ? (
          <Text selectable style={{ color: c.foregroundMuted, fontSize: sm }}>
            {detail.path}
          </Text>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={expanded ? "收起目录详情" : "展开目录详情"}
            aria-expanded={expanded}
            accessibilityState={{ expanded }}
            onPress={() => expand(!expanded)}
            testID="t3-menu-path"
            style={[row, { gap: 5, minHeight: anchor ? 21 : 36 }]}
          >
            <Text
              numberOfLines={expanded ? undefined : 1}
              ellipsizeMode="middle"
              selectable={expanded}
              style={[flex, { color: c.foregroundMuted, fontSize: sm }]}
            >
              {expanded ? detail.path : shortPath(detail.path)}
            </Text>
            <Icon
              name={expanded ? "ChevronUp" : "ChevronDown"}
              size={13}
              color={c.foregroundMuted}
            />
          </Pressable>
        )}
      </View>
      {divider}
      {page === "actions" ? (
        <>
          {session ? (
            <>
              {pin(session)}
              {action("设置会话别名", "Pencil", () => go("alias"), !online)}
              {action(
                "归档会话",
                "Archive",
                () => void perform(() => archiveAgent(session)),
                !online || !session.quickArchive,
              )}
              {group ? divider : null}
              {group && group.name !== title ? (
                <Text
                  numberOfLines={expanded ? undefined : 1}
                  style={{ color: c.foregroundMuted, fontSize: sm, paddingHorizontal: 10 }}
                >
                  {group.name}
                </Text>
              ) : null}
            </>
          ) : null}
          {group ? (
            <>
              {action("打开工作区", "FolderOpen", () => {
                close();
                view.navigation.openWorkspace(group.ref);
              })}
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
              {action("归档工作区", "Archive", () => go("archive"), !online, true)}
            </>
          ) : null}
          {"editIcon" in target ? (
            <>
              {action(
                "新建工作区",
                "Plus",
                () => {
                  close();
                  view.navigation.openProject(target.ref);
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
      ) : confirm ? (
        <>
          <Text style={{ color: c.statusWarning, fontSize: base, padding: 10 }}>
            本工作区及全部会话将归档，当前可见 {confirm.count} 个会话。正在执行的任务可能停止。
            {confirm.worktree
              ? "如果这是最后一个引用，Paseo 可能同时移除托管的工作树。请先保存更改。"
              : "如果目录由 Paseo 托管，归档最后一个引用也可能移除目录。"}
          </Text>
          {action(
            "确认归档",
            "Archive",
            () => void perform(() => archiveGroup(confirm)),
            !online,
            true,
          )}
        </>
      ) : session ? (
        <>
          <Text style={{ color: c.foregroundMuted, fontSize: sm, padding: 8 }}>
            仅修改显示名称，留空恢复原名。
          </Text>
          <TextInput
            accessibilityLabel="会话别名"
            value={name}
            onChangeText={input}
            autoFocus
            maxLength={128}
            editable={!busy}
            style={{
              color: c.foreground,
              borderColor: c.border,
              borderWidth: 1,
              padding: 10,
              borderRadius: 8,
              minHeight: 44,
            }}
          />
          {action(
            "保存别名",
            "Check",
            () =>
              void perform(() =>
                getPaseoClient(session.ref.hostId)
                  .agents.ref(session.ref.id)
                  .setMetadata({ [aliasKey]: name.trim() || null }),
              ),
            !online,
          )}
        </>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={{ color: c.statusDanger, padding: 8, fontSize: sm }}>
          {error}
        </Text>
      ) : null}
      {page !== "actions" || !anchor ? action("取消", "X", dismiss) : null}
    </>
  );
  return anchor ? (
    <DesktopMenu view={view} anchor={anchor} close={dismiss}>
      {content}
    </DesktopMenu>
  ) : (
    <Modal
      open
      title={labels[detail.ref.kind] + "操作"}
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
    >
      <Modal.Content contentContainerStyle={{ padding: 12, gap: 3 }}>{content}</Modal.Content>
    </Modal>
  );
}
