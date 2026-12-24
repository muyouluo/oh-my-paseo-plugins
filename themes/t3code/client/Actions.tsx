import { fieldOutline, hint, navigateMenu } from "./web";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { View, Pressable, Text, type GestureResponderEvent } from "react-native";
import { DesktopMenu, type Anchor } from "./DesktopMenu";
import { Icon, Modal, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import {
  getPaseoClient,
  useRpc,
  useSettings,
  type WorkspaceRef,
  type ProjectRef,
  type AgentRef,
  type PluginSidebarViewProps,
} from "@getpaseo/plugin/client";
import { bookmarks } from "./Preferences";
import { aliasKey, flip } from "./navigation";
import { archiveSession, archiveWorkspace, deleteSession, type RemoveSession } from "./archive";
import { removeSession } from "../shared/deleteSession";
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
  visibleCount: number;
  diff: { additions: number; deletions: number } | null;
};
type SessionTarget = Common & {
  ref: AgentRef;
  alias: string;
  originalTitle: string;
  workspaceId: string;
  provider: string;
  lastActivity?: string;
  blockedReason: string | undefined;
  workspace?: WorkspaceTarget;
};
type Target =
  | WorkspaceTarget
  | SessionTarget
  | (Common & { ref: ProjectRef; editIcon: () => void });
type Props = { view: PluginSidebarViewProps; target: Target };
type CommandEvent = {
  clientX?: number;
  clientY?: number;
  preventDefault(): void;
  stopPropagation(): void;
};
const labels = { agent: "会话", workspace: "工作区", project: "项目" };

function workspaceOf(target: Target) {
  return "rename" in target ? target : "alias" in target ? target.workspace : undefined;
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
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const container = useRef<View>(null);
  const menuRef = useRef<View>(null);
  const version = useRef(0);
  const armed = useRef<number | null>(null);
  const desktop = view.layout.platform === "web" && !view.layout.compact;
  const tools = desktop && !touching && (hover || busy) && !anchor;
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
    session?.blockedReason,
    workspace?.ref.key,
    workspace?.count,
    workspace?.worktree,
  ]);

  function menu() {
    if (busy || anchor) return;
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
    if (busy || anchor) return;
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

  async function archiveAgent(item: SessionTarget) {
    const at = version.current;
    if (item.blockedReason) throw new Error(item.blockedReason);
    await archiveSession(getPaseoClient(item.ref.hostId), item, () => at === version.current);
    lastArchiveAt = Date.now();
    toast.show(
      item.host +
        " · 已归档「" +
        shortName(item.name) +
        "」。在原工作区的「命令中心 → 已归档」恢复",
      { durationMs: 5200 },
    );
  }

  async function quick(item: SessionTarget, { nativeEvent }: GestureResponderEvent) {
    const pressed = armed.current;
    armed.current = null;
    if (busy || !tools || pressed !== version.current || Date.now() - lastArchiveAt < 450) return;
    if (nativeEvent.pageX && nativeEvent.pageY) {
      lastShortcut = { x: nativeEvent.pageX, y: nativeEvent.pageY, at: Date.now() };
    }
    setBusy(true);
    try {
      await archiveAgent(item);
    } catch (error) {
      toast.error(userError(error));
    } finally {
      setBusy(false);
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
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPressIn={() => {
            if (tools) armed.current = version.current;
          }}
          onPress={(event) => {
            event.stopPropagation();
            void quick(item, event);
          }}
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 7,
            backgroundColor: pressed || hovered ? c.surface2 : "transparent",
          })}
        >
          <Icon name={busy ? "Loader" : "Archive"} color={c.foregroundMuted} size={15} />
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
            workspace?.ref.key,
            workspace?.count,
          ])}
          view={view}
          target={target}
          anchor={anchor === "sheet" ? null : anchor}
          archiveAgent={archiveAgent}
          deleteAgent={async (item, remove) => {
            const at = version.current;
            if (item.blockedReason) throw new Error(item.blockedReason);
            await deleteSession(
              getPaseoClient(item.ref.hostId),
              item,
              () => version.current === at,
              remove,
            );
            toast.show(item.host + " · 已删除会话「" + shortName(item.name) + "」");
          }}
          archiveGroup={async (group) => {
            const at = version.current;
            await archiveWorkspace(
              getPaseoClient(group.ref.hostId),
              group,
              () => version.current === at,
            );
            toast.show(group.host + " · 工作区「" + shortName(group.name) + "」已归档");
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
  deleteAgent,
  archiveAgent,
  archiveGroup,
}: Props & {
  anchor: Anchor | null;
  close: () => void;
  deleteAgent: (item: SessionTarget, remove: RemoveSession) => Promise<void>;
  archiveAgent: (item: SessionTarget) => Promise<void>;
  archiveGroup: (item: WorkspaceTarget) => Promise<void>;
}) {
  const pins = useSettings(bookmarks);
  const remove = useRpc(removeSession);
  const session = "alias" in target ? target : undefined;
  const group = workspaceOf(target);
  const { online, host } = target;
  const c = view.theme.colors;
  const sm = view.theme.fontSize?.sm ?? 12;
  const base = view.theme.fontSize?.base ?? 14;
  const toast = useToast();
  const [page, go] = useState<"actions" | "archive" | "delete" | "alias">("actions");
  const [name, input] = useState(session?.alias ?? "");
  const [editingAlias, focusAlias] = useState(false);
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
  const confirm = page === "archive" ? group : undefined;
  const deleting = page === "delete" ? session : undefined;
  const detail = confirm ?? target;
  const full = !!confirm || !!deleting || expanded;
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
          numberOfLines={full || session?.blockedReason ? undefined : session ? 2 : 1}
          style={{ color: c.foregroundMuted, fontSize: sm }}
        >
          {host}
          {online ? "" : " · 离线"}
          {session && !confirm ? " · " + session.provider : null}
          {online && !confirm && session?.blockedReason ? (
            <Text style={{ color: c.statusWarning }}>{" · " + session.blockedReason}</Text>
          ) : null}
          {session?.lastActivity && !confirm
            ? (anchor ? " · " : "\n") + session.lastActivity
            : null}
          {group?.shared ? " · 共享目录" : null}
          {group?.worktree ? " · Worktree" : null}
          {group?.branch ? " · " + group.branch : null}
        </Text>
        {confirm || deleting ? (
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
                !online || !!session.blockedReason,
              )}
              {action(
                "删除会话",
                "Trash2",
                () => go("delete"),
                !online || !!session.blockedReason,
                true,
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
      ) : deleting ? (
        <>
          <Text style={{ color: c.statusDanger, fontSize: base, padding: 10 }}>
            将永久删除这条 Paseo
            会话及其历史，所有设备同步，无法从归档恢复。工作区、文件和其他会话会保留。
          </Text>
          {action(
            "确认永久删除",
            "Trash2",
            () => void perform(() => deleteAgent(deleting, remove)),
            !online || !!deleting.blockedReason,
            true,
            "确认永久删除会话 · " + host + " · " + deleting.name,
          )}
        </>
      ) : confirm ? (
        <>
          <Text style={{ color: c.statusWarning, fontSize: base, padding: 10 }}>
            将归档整个工作区{confirm.count ? "和全部 " + confirm.count + " 个会话" : ""}
            ，从侧栏移除。
            {confirm.count > confirm.visibleCount
              ? "其中 " + (confirm.count - confirm.visibleCount) + " 个会话未在当前筛选中显示。"
              : ""}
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
            "确认归档工作区 · " + host + " · " + confirm.name,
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
      title={confirm ? host + " · " + shortName(title) : labels[detail.ref.kind] + "操作"}
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
    >
      <Modal.Content contentContainerStyle={{ padding: 12, gap: 3 }}>{content}</Modal.Content>
    </Modal>
  );
}
