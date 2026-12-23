import { sidebarColors } from "./palettes";
import { hint } from "./web";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  useAgent,
  useProject,
  useWorkspace,
  type PluginSidebarViewProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon, ProviderIcon } from "@getpaseo/plugin/client/ui";
import { ActionRow, type WorkspaceTarget } from "./Actions";
import { ProjectMark } from "./ProjectMark";
import { aliasKey } from "./navigation";
import { activity, timestamp } from "./status";
import type { Entry, Group, ProjectEntry, Session } from "./entries";

type Sidebar = PluginSidebarViewProps;
type Props = {
  item: Entry;
  view: Sidebar;
  rename: (ref: WorkspaceRef) => void;
  fold: (key: string) => void;
  onOpen: (key: string) => void;
  showProvider: boolean;
  multi: boolean;
};

const line = { flexDirection: "row", alignItems: "center" } as const;
const center = { justifyContent: "center", alignItems: "center" } as const;
const flex = { minWidth: 0, flex: 1 };
const numbers = { fontVariant: ["tabular-nums" as const] };

// The light palette selects a white row on an almost white sidebar. Paint
// the outline over it so focus never changes text width or hit positions.
function Outline({ color }: { color: string }) {
  if (color === "transparent") return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        borderRadius: 8,
        borderColor: color,
        borderWidth: 1,
      }}
    />
  );
}

function touch(view: Sidebar) {
  return view.layout.compact || view.layout.platform !== "web";
}

// FlatList relies on these exact dimensions for scroll restoration. All rows
// share one leading axis and the trailing action slots drawn by ActionRow.
export function measure(view: Sidebar) {
  const height = Math.max(
    touch(view) ? 46 : 34,
    Math.ceil((view.theme.fontSize?.base ?? 14) * 1.85),
  );
  return { height, section: height + 10 };
}

function GitStat({ view, diff }: { view: Sidebar; diff: WorkspaceTarget["diff"] }) {
  if (!diff || !(diff.additions + diff.deletions)) return null;
  const { colors: c, fontSize } = view.theme;
  const size = fontSize?.sm ?? 12;
  return (
    <Text
      numberOfLines={1}
      style={{
        color: c.foregroundMuted,
        maxWidth: "35%",
        marginLeft: 6,
        fontSize: size,
        ...numbers,
      }}
    >
      <Text style={{ color: c.statusSuccess }}>+{diff.additions}</Text>
      <Text style={{ color: c.statusDanger }}> −{diff.deletions}</Text>
    </Text>
  );
}

function Project({
  item,
  view,
  fold,
  multi,
}: Pick<Props, "view" | "fold" | "multi"> & { item: ProjectEntry }) {
  const { ref, label, expanded, merged, pinned, host, online, iconKey } = item;
  const project = useProject(ref);
  const [editing, setEditing] = useState(false);
  const { colors: c, fontSize } = view.theme;
  const ink = sidebarColors(c);
  const { height, section } = measure(view);
  const compact = touch(view);
  const source = item.kind === "source";
  const group = !source && merged;
  const title = project?.displayName || label;
  const showHost = !source && !group && multi;
  const origin = source ? label : host;
  const size = fontSize?.sm ?? 12;
  const editIcon = () => setEditing(true);

  function contents(menu?: () => void, hover = false) {
    return (
      <View
        style={[
          line,
          flex,
          { height, borderRadius: 8, backgroundColor: hover ? ink.hover : "transparent" },
        ]}
      >
        {(!source || editing) && (
          <ProjectMark
            key={iconKey}
            view={view}
            project={ref}
            label={title}
            iconKey={iconKey}
            source={source}
            editing={editing}
            setEditing={setEditing}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          ref={hint(source ? origin : title)}
          accessibilityLabel={[title, group ? null : origin, !online && "离线"]
            .filter(Boolean)
            .join(" · ")}
          onPress={() => fold(item.foldKey)}
          onLongPress={menu}
          style={[line, flex, { height, paddingRight: group ? 8 : compact ? 0 : 28 }]}
        >
          {source ? (
            <View style={[center, { width: compact ? 44 : 34 }]}>
              <Icon name="Server" size={14} color={c.foregroundMuted} />
            </View>
          ) : null}
          <View style={[line, flex, { gap: 5 }]}>
            <Text
              numberOfLines={1}
              style={{
                flexShrink: 1,
                color: source ? c.foregroundMuted : ink.text,
                fontSize: source ? size : (fontSize?.base ?? 14),
                fontWeight: source ? "500" : "600",
              }}
            >
              {label}
            </Text>
            {pinned && (!group || !expanded) ? (
              <Icon name="Pin" size={12} color={c.accent} />
            ) : null}
            <Icon
              name={expanded ? "ChevronDown" : "ChevronRight"}
              size={13}
              color={c.foregroundMuted}
            />
          </View>
          {showHost || !online ? (
            <Text
              numberOfLines={1}
              style={{
                maxWidth: "32%",
                marginLeft: 4,
                fontSize: size,
                color: c.foregroundMuted,
              }}
            >
              {showHost ? host : ""}
              {!online ? (showHost ? " · 离线" : "离线") : ""}
            </Text>
          ) : null}
        </Pressable>
        {!group ? (
          <Pressable
            ref={hint("在 " + title + " · " + origin + " 新建工作区")}
            testID="t3-new-workspace"
            accessibilityRole="button"
            accessibilityLabel={"在 " + title + " · " + origin + " 新建工作区"}
            disabled={!online}
            onPress={() => view.navigation.openProject(ref)}
            style={({ pressed }) => [
              center,
              {
                width: compact ? 44 : 28,
                marginRight: compact ? 44 : 0,
                height,
                opacity: online ? 1 : 0.35,
                backgroundColor: pressed ? c.surface2 : "transparent",
                borderRadius: 8,
              },
            ]}
          >
            <Icon name="Plus" size={16} color={c.foregroundMuted} />
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={source ? { height } : { height: section, paddingTop: 10 }}>
      {group ? (
        contents()
      ) : project ? (
        <ActionRow
          view={view}
          target={{ ref, name: title, path: project.rootPath, host, online, pinned, editIcon }}
        >
          {contents}
        </ActionRow>
      ) : null}
    </View>
  );
}

function badge(
  state: ReturnType<typeof activity>,
  unresolved: boolean,
  retained: string | undefined,
  ink: ReturnType<typeof sidebarColors>,
) {
  if (state === "permission" || unresolved)
    return {
      label: state === "permission" ? "待确认" : "需输入",
      icon: "TriangleAlert",
      color: state === "permission" ? ink.approval : ink.input,
    };
  switch (state) {
    case "error":
      return { label: "失败", icon: "CircleX", color: ink.failure };
    case "running":
      return { label: "运行中", icon: "CircleDashed", color: ink.work };
    case "waiting":
      return { label: "等待", icon: "Clock", color: ink.detail };
    case "unread":
      return { label: "未读", icon: null, color: ink.unread };
    case "offline":
      return { label: "离线", icon: "CloudOff", color: ink.detail };
    default:
      return { label: retained, icon: retained ? "Check" : null, color: ink.detail };
  }
}

type ConversationProps = Pick<Props, "view" | "onOpen" | "showProvider">;
function Conversation({
  item,
  view,
  onOpen,
  showProvider,
  workspace,
}: ConversationProps & {
  item: Session;
  workspace?: WorkspaceTarget & { title?: string | null };
}) {
  const { ref, pending, online, host, pinned } = item;
  const agent = useAgent(ref, (a) => ({
    status: a.status,
    workspaceId: a.workspaceId,
    attentionReason: a.attentionReason,
    requiresAttention: a.requiresAttention,
    backgroundWork: a.backgroundWork,
    lastActivityAt: a.lastActivityAt,
    provider: a.provider,
    title: a.title,
    alias: typeof a.metadata[aliasKey] === "string" ? a.metadata[aliasKey].trim() : "",
    cwd: a.cwd,
    model: a.model,
  }));
  const { colors: c, fontSize } = view.theme;
  const ink = sidebarColors(c);
  const { height } = measure(view);
  const compact = touch(view);
  if (!agent) return <View style={{ height }} />;
  const active =
    view.active.agent?.key === ref.key ||
    (!view.active.agent && !!workspace && view.active.workspace?.key === workspace.ref.key);
  const state = pending ? "permission" : activity(agent, online);
  const urgency = state === "permission" || item.single?.unresolved;
  const title = agent.title || agent.model || agent.provider;
  const name = agent.alias || workspace?.title || title;
  const favorite = pinned || workspace?.pinned;
  // Keep the state marker visible when the trailing time gives way to tools.
  const {
    label: status,
    color,
    icon,
  } = badge(state, !!item.single?.unresolved, item.retained, ink);
  // Unread already has a leading dot and a stronger title. Keep the
  // timestamp so the latest activity remains visible in the queue.
  const trailing = online && state !== "unread" ? status : undefined;
  const blockedReason = !online
    ? "请先连接主机"
    : urgency
      ? "请先处理会话中的输入或审批请求"
      : state === "running"
        ? "运行结束后可归档"
        : agent.requiresAttention
          ? "请先查看会话中的新消息或错误"
          : agent.backgroundWork.count
            ? "请先等待后台任务结束"
            : agent.status !== "idle" && agent.status !== "closed"
              ? "会话空闲后可归档"
              : undefined;

  return (
    <ActionRow
      view={view}
      target={{
        ref,
        name,
        originalTitle: title,
        path: agent.cwd,
        online,
        host,
        pinned,
        alias: agent.alias,
        workspace,
        workspaceId: agent.workspaceId,
        quickArchive: !blockedReason,
        blockedReason,
      }}
    >
      {(menu, hover) => (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          aria-current={active ? "page" : undefined}
          ref={hint([name, agent.provider, host, status].filter(Boolean).join(" · "))}
          accessibilityLabel={[name, status, favorite && "已置顶", agent.provider, host]
            .filter(Boolean)
            .join(" · ")}
          onLongPress={menu}
          onPress={() => {
            onOpen(ref.key);
            view.navigation.openAgent(ref);
          }}
          style={({ pressed }) => [
            line,
            flex,
            {
              height,
              paddingLeft: workspace ? 0 : 17,
              paddingRight: compact ? 44 : 0,
              borderRadius: 8,
              backgroundColor: active ? ink.active : pressed || hover ? ink.hover : "transparent",
            },
          ]}
        >
          {active ? <Outline color={ink.outline} /> : null}
          {!workspace && !active ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: compact ? 22 : 17,
                width: 1,
                height,
                backgroundColor: c.border,
              }}
            />
          ) : null}
          <View style={[center, { width: compact ? 44 : 34 }]}>
            {icon ? (
              <Icon name={icon} size={14} color={color} />
            ) : state === "unread" ? (
              <View style={{ width: 7, height: 7, backgroundColor: ink.unread, borderRadius: 4 }} />
            ) : favorite ? (
              <Icon name="Pin" size={13} color={c.accent} />
            ) : showProvider ? (
              <ProviderIcon
                provider={agent.provider}
                hostId={ref.hostId}
                size={15}
                color={active ? c.foreground : c.foregroundMuted}
              />
            ) : null}
          </View>
          <Text
            numberOfLines={1}
            style={[
              flex,
              {
                fontSize: fontSize?.base ?? 14,
                fontWeight: active || state === "unread" ? "500" : "400",
                color: active || state === "unread" || urgency ? ink.text : ink.normal,
              },
            ]}
          >
            {name}
          </Text>
          {workspace && item.single?.stats ? <GitStat view={view} diff={workspace.diff} /> : null}
          <View
            pointerEvents="none"
            style={{
              width: 56,
              alignItems: "flex-end",
              paddingRight: compact ? 2 : 6,
              opacity: hover ? 0 : 1,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                ...numbers,
                fontSize: fontSize?.sm ?? 12,
                color: trailing ? color : ink.detail,
              }}
            >
              {trailing || timestamp(agent.lastActivityAt)}
            </Text>
          </View>
        </Pressable>
      )}
    </ActionRow>
  );
}

function Workspace({
  item,
  view,
  fold,
  rename,
  onOpen,
  showProvider,
  single,
}: Omit<Props, "item" | "multi"> & { item: Group; single?: Session }) {
  const { ref, host, pinned, online, unresolved, expanded, hasChildren, count, visibleCount } =
    item;
  const workspace = useWorkspace(ref);
  const { colors: c, fontSize } = view.theme;
  const ink = sidebarColors(c);
  const { height } = measure(view);
  const compact = touch(view);
  if (!workspace) return <View style={{ height }} />;
  const name = workspace.title || workspace.name;
  const target: WorkspaceTarget = {
    ref,
    path: workspace.directory,
    name,
    host,
    pinned,
    online,
    count,
    visibleCount,
    branch: workspace.branch,
    shared: item.shared,
    worktree: workspace.kind === "worktree",
    diff: online ? workspace.diffStat : null,
    rename: () => rename(ref),
  };
  if (single)
    return (
      <Conversation
        item={single}
        view={view}
        onOpen={onOpen}
        showProvider={showProvider}
        workspace={{ ...target, title: workspace.title }}
      />
    );
  const current = view.active.workspace?.key === ref.key && (!view.active.agent || !expanded);
  const status = unresolved
    ? "需输入"
    : online && !expanded && workspace.indicator !== "done"
      ? workspace.indicatorLabel
      : null;
  const textColor =
    unresolved || workspace.indicator === "needs_input"
      ? ink.input
      : workspace.indicator === "failed"
        ? ink.failure
        : workspace.indicator === "attention"
          ? ink.unread
          : workspace.indicator === "running"
            ? ink.work
            : ink.detail;

  return (
    <ActionRow view={view} target={target}>
      {(menu, hover) => (
        <View
          style={[
            line,
            flex,
            {
              height,
              borderRadius: 8,
              backgroundColor: current ? ink.active : hover ? ink.hover : "transparent",
            },
          ]}
        >
          {current ? <Outline color={ink.outline} /> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={(hasChildren ? (expanded ? "折叠" : "展开") : "打开") + name}
            accessibilityState={hasChildren ? { expanded } : undefined}
            onPress={() => (hasChildren ? fold(ref.key) : view.navigation.openWorkspace(ref))}
            onLongPress={menu}
            style={[center, { height, width: compact ? 44 : 34 }]}
          >
            <Icon
              name={hasChildren ? (expanded ? "ChevronDown" : "ChevronRight") : "Layers"}
              size={14}
              color={c.foregroundMuted}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: current }}
            aria-current={current ? "page" : undefined}
            ref={hint([name, host].join(" · "))}
            accessibilityLabel={[name, host, status, visibleCount + " 个会话"]
              .filter(Boolean)
              .join(" · ")}
            onLongPress={menu}
            onPress={() => view.navigation.openWorkspace(ref)}
            style={[line, flex, { height, gap: 4, paddingRight: compact ? 44 : 0 }]}
          >
            {pinned ? <Icon name="Pin" color={c.accent} size={12} /> : null}
            <Text
              numberOfLines={1}
              style={[
                flex,
                {
                  fontSize: fontSize?.base ?? 14,
                  color: hasChildren ? ink.text : ink.normal,
                  fontWeight: "500",
                },
              ]}
            >
              {name}
            </Text>
            {status ? (
              <Text
                numberOfLines={1}
                style={{ maxWidth: "30%", fontSize: fontSize?.sm ?? 12, color: textColor }}
              >
                {status}
              </Text>
            ) : null}
            {item.stats ? <GitStat view={view} diff={workspace.diffStat} /> : null}
            <View style={[center, { width: compact ? 44 : 28, marginLeft: compact ? 0 : 28 }]}>
              {visibleCount ? (
                <Text
                  numberOfLines={1}
                  style={{ ...numbers, fontSize: fontSize?.sm ?? 12, color: ink.detail }}
                >
                  {visibleCount > 99 ? "99+" : visibleCount}
                </Text>
              ) : null}
            </View>
          </Pressable>
        </View>
      )}
    </ActionRow>
  );
}

export function SidebarRow({ item, view, rename, fold, onOpen, showProvider, multi }: Props) {
  if (item.kind === "project" || item.kind === "source")
    return <Project item={item} view={view} fold={fold} multi={multi} />;
  const actions = { view, fold, rename, onOpen, showProvider };
  if (item.kind === "workspace") return <Workspace item={item} {...actions} />;
  if (item.single) return <Workspace item={item.single} single={item} {...actions} />;
  return <Conversation item={item} view={view} onOpen={onOpen} showProvider={showProvider} />;
}
