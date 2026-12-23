import { useRef, useState, type ReactNode } from "react";
import { View, Pressable, Text } from "react-native";
import { Icon, Modal, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import {
  getPaseoClient,
  useSettings,
  type WorkspaceRef,
  type ProjectRef,
  type AgentRef,
  type PluginSidebarViewProps,
} from "@getpaseo/plugin/client";
import { bookmarks } from "./Preferences";
import { aliasKey, flip } from "./navigation";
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
  diff: { additions: number; deletions: number } | null;
};
type Target =
  | WorkspaceTarget
  | (Common & { ref: ProjectRef })
  | (Common & { ref: AgentRef; alias: string; workspace?: WorkspaceTarget });
type Props = { view: PluginSidebarViewProps; target: Target };
export function ActionRow({
  view,
  target,
  children,
}: Props & { children: (open: () => void, hover: boolean) => ReactNode }) {
  const [hover, set] = useState(false);
  const [open, show] = useState(false);
  const desktop = view.layout.platform === "web" && !view.layout.compact;
  const menu = () => show(true);
  const actions =
    view.layout.platform === "web"
      ? {
          onContextMenu: (event: { preventDefault(): void; stopPropagation(): void }) => {
            event.preventDefault();
            event.stopPropagation();
            menu();
          },
        }
      : {};
  return (
    <View
      {...actions}
      onPointerEnter={() => set(true)}
      onPointerLeave={() => set(false)}
      style={[row, { gap: 0 }]}
    >
      {children(menu, desktop && hover)}
      {desktop ? (
        <Pressable
          testID={"t3-more-" + target.ref.kind}
          accessibilityRole="button"
          accessibilityLabel={target.name + " 的操作"}
          pointerEvents={hover ? "auto" : "none"}
          onFocus={() => set(true)}
          onBlur={() => set(false)}
          onPress={menu}
          style={{
            position: "absolute",
            right: target.ref.kind === "project" ? 30 : 0,
            width: 28,
            minHeight: 32,
            alignItems: "center",
            justifyContent: "center",
            opacity: hover ? 1 : 0,
          }}
        >
          <Icon name="Ellipsis" color={view.theme.colors.foregroundMuted} size={15} />
        </Pressable>
      ) : null}
      {open ? (
        <Options
          view={view}
          target={target}
          close={() => {
            show(false);
            set(false);
          }}
        />
      ) : null}
    </View>
  );
}
function Options({ view, target, close }: Props & { close: () => void }) {
  const pins = useSettings(bookmarks);
  const [workspacePage, openWorkspace] = useState(false);
  const parent = "workspace" in target ? target.workspace : undefined;
  const details = "rename" in target ? target : parent;
  const current = workspacePage && parent ? parent : target;
  const { ref, online, pinned } = current;
  const c = view.theme.colors;
  const toast = useToast();
  const [page, go] = useState<"actions" | "archive" | "alias">("actions");
  const [name, input] = useState("alias" in target ? target.alias : "");
  const [error, fail] = useState("");
  const [busy, set] = useState(false);
  const working = useRef(false);
  const type = { agent: "会话", workspace: "工作区", project: "项目" }[ref.kind];
  const scope = ref.kind === "workspace" ? "" : "（本设备）";
  async function perform(fn: () => Promise<unknown>) {
    if (working.current) return;
    working.current = true;
    set(true);
    fail("");
    try {
      await fn();
      close();
    } catch (e) {
      fail(e instanceof Error ? e.message : "操作失败，请重试");
    } finally {
      working.current = false;
      set(false);
    }
  }
  async function pin() {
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
  }
  async function archive() {
    const api = getPaseoClient(ref.hostId);
    if (ref.kind === "agent") await api.agents.ref(ref.id).archive();
    if (ref.kind === "workspace") {
      const result = await api.workspaces.ref(ref.id).archive();
      if (!result.archivedAt)
        throw new Error(result.error || "Paseo 已阻止归档，请在默认侧栏检查归档警告。");
    }
    toast.show(type + "已归档");
  }
  function action(label: string, icon: string, fn: () => void, disabled = false, danger = false) {
    const color = danger ? c.statusDanger : c.foreground;
    return (
      <Pressable
        accessibilityRole="button"
        disabled={disabled || busy}
        onPress={fn}
        style={({ pressed }) => [
          row,
          {
            opacity: disabled || busy ? 0.45 : 1,
            minHeight: 46,
            paddingHorizontal: 10,
            borderRadius: 9,
            backgroundColor: pressed ? c.surface2 : "transparent",
          },
        ]}
      >
        <Icon name={icon} size={16} color={color} />
        <Text style={[flex, { color }]}>{label}</Text>
      </Pressable>
    );
  }
  return (
    <Modal
      open
      title={type + "操作"}
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <Modal.Content contentContainerStyle={{ padding: 16, gap: 5 }}>
        <Text style={{ color: c.foreground, fontWeight: "600" }}>{current.name}</Text>
        {parent && !workspacePage && parent.name !== current.name ? (
          <Text style={{ color: c.foregroundMuted }}>工作区 · {parent.name}</Text>
        ) : null}
        <Text style={{ color: c.foregroundMuted }}>
          {[
            current.host,
            online ? null : "离线",
            details?.shared ? "共享目录" : null,
            details?.worktree ? "Worktree" : null,
            details?.branch,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
        <Text selectable style={{ color: c.foregroundMuted, paddingBottom: 10 }}>
          {current.path}
        </Text>
        {online && details?.diff && details.diff.additions + details.diff.deletions > 0 ? (
          <View style={[row, { marginBottom: 6 }]}>
            <Text style={{ color: c.foregroundMuted }}>目录改动</Text>
            <Text style={{ color: c.statusSuccess }}>+{details.diff.additions}</Text>
            <Text style={{ color: c.statusDanger }}>−{details.diff.deletions}</Text>
          </View>
        ) : null}
        {page === "actions" ? (
          <>
            {action(
              (pinned ? "取消置顶" : "置顶") + type + scope,
              pinned ? "PinOff" : "Pin",
              () => void perform(pin),
              ref.kind === "workspace" ? !online : pins.status !== "ready",
            )}
            {parent && !workspacePage
              ? action("工作区操作", "Layers", () => {
                  fail("");
                  openWorkspace(true);
                })
              : null}
            {"rename" in current
              ? action("打开工作区", "FolderOpen", () => {
                  close();
                  view.navigation.openWorkspace(current.ref);
                })
              : null}
            {"rename" in current
              ? action(
                  "重命名工作区",
                  "Pencil",
                  () => {
                    close();
                    current.rename();
                  },
                  !online,
                )
              : null}
            {ref.kind === "agent"
              ? action("设置会话别名", "Pencil", () => go("alias"), !online)
              : null}
            {ref.kind === "project"
              ? action(
                  "新建工作区",
                  "Plus",
                  () => {
                    close();
                    view.navigation.openProject(ref);
                  },
                  !online,
                )
              : null}
            {ref.kind !== "project"
              ? action("归档" + type, "Archive", () => go("archive"), !online, true)
              : null}
          </>
        ) : page === "archive" ? (
          <>
            <Text style={{ color: c.statusWarning }}>
              {ref.kind === "workspace"
                ? "工作区及其会话将归档。最后一个引用被归档时，Paseo 可能移除托管的工作树目录。请先保存更改。"
                : "会话将从列表移除，正在执行的任务可能停止。"}
            </Text>
            {action("确认归档", "Archive", () => void perform(archive), !online, true)}
          </>
        ) : (
          <>
            <Text style={{ color: c.foregroundMuted }}>
              只修改 T3 Code 的显示名称，清空可恢复原名。
            </Text>
            <TextInput
              accessibilityLabel="会话别名"
              value={name}
              onChangeText={input}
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
                  getPaseoClient(ref.hostId)
                    .agents.ref(ref.id)
                    .setMetadata({ [aliasKey]: name.trim() || null }),
                ),
              !online,
            )}
          </>
        )}
        {error ? (
          <Text accessibilityRole="alert" style={{ color: c.statusDanger }}>
            {error}
          </Text>
        ) : null}
        {workspacePage && page === "actions"
          ? action("返回会话操作", "ArrowLeft", () => {
              fail("");
              openWorkspace(false);
            })
          : null}
        {action("取消", "X", close)}
      </Modal.Content>
    </Modal>
  );
}
