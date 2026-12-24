import { sidebarColors } from "./palettes";
import { hint } from "./web";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import {
  useProject,
  useWorkspace,
  type PluginSidebarViewProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon, ProviderIcon } from "@getpaseo/plugin/client/ui";
import {
  ActionRow,
  rowPress,
  useSessionInfo,
  sessionTarget,
  type WorkspaceTarget,
} from "./Actions";
import { ProjectMark } from "./ProjectMark";
import { activity } from "./status";
import type { CleanupTarget } from "./WorkspaceCleanup";
import { type HostEntry, type Entry, type Group, type ProjectEntry, type Session } from "./entries";

type Sidebar = PluginSidebarViewProps;
type Props = {
  item: Entry;
  view: Sidebar;
  rename: (ref: WorkspaceRef) => void;
  cleanup: (target: CleanupTarget) => void;
  remove: (ref: WorkspaceRef) => Promise<void>;
  archived: (ref: WorkspaceRef) => void;
  fold: (key: string) => void;
  onOpen: (key: string) => void;
  showProvider: boolean;
  multi: boolean;
};

const line = { flexDirection: "row", alignItems: "center" } as const;
const center = { justifyContent: "center", alignItems: "center" } as const;
const flex = { minWidth: 0, flex: 1 };
const numbers = { fontVariant: ["tabular-nums" as const] };

const ReducedMotion = createContext(true);

// One listener for the sidebar. The native indicator animates without updating
// the list or scheduling a JavaScript timer for every running conversation.
export function SidebarMotion({ children }: { children: ReactNode }) {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    let pending = true;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      pending = false;
      setReduce(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(
      (value) => {
        if (pending) setReduce(value);
      },
      () => {
        /* Keep the static indicator if the system preference is unavailable. */
      },
    );
    return () => {
      pending = false;
      subscription?.remove();
    };
  }, []);
  return <ReducedMotion.Provider value={reduce}>{children}</ReducedMotion.Provider>;
}

function RunningIndicator({ color }: { color: string }) {
  return useContext(ReducedMotion) ? (
    <Icon name="CircleDashed" color={color} size={14} />
  ) : (
    <ActivityIndicator
      testID="t3-running"
      accessibilityLabel="运行中"
      size={Platform.OS === "ios" ? "small" : 14}
      style={Platform.OS === "ios" ? { transform: [{ scale: 0.7 }] } : undefined}
      color={color}
    />
  );
}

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
// share a leading axis and a right edge for status and counts.
export function measure(view: Sidebar) {
  const height = Math.max(
    touch(view) ? 46 : 34,
    Math.ceil((view.theme.fontSize?.base ?? 14) * 1.85),
  );
  const task = Math.max(
    height,
    Math.ceil(((view.theme.fontSize?.base ?? 14) + (view.theme.fontSize?.sm ?? 12)) * 1.4) + 14,
  );
  return { height, section: height + 10, task };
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

function Disclosure({ view, expanded }: { view: Sidebar; expanded: boolean }) {
  return (
    <View style={{ width: 14, flexShrink: 0 }}>
      <Icon
        name={expanded ? "ChevronDown" : "ChevronRight"}
        size={14}
        color={view.theme.colors.foregroundMuted}
      />
    </View>
  );
}

function HostRow({ item, view, fold }: Pick<Props, "view" | "fold"> & { item: HostEntry }) {
  const { colors: c, fontSize } = view.theme;
  const ink = sidebarColors(c);
  const { height, section } = measure(view);
  const { label, projects, online, pending, expanded, hasItems } = item;
  const active = (view.active.agent?.hostId ?? view.active.workspace?.hostId) === item.id;
  const status = !online ? "离线" : pending ? pending + " 待处理" : "";
  const description = [label, projects + " 个项目", status, active && "当前主机"]
    .filter(Boolean)
    .join(" · ");
  return (
    <View style={{ height: section, paddingTop: 5, backgroundColor: c.surface0 }}>
      <Pressable
        testID="t3-host"
        accessibilityRole="button"
        accessibilityLabel={description}
        accessibilityState={{ expanded: hasItems && expanded, disabled: !hasItems }}
        ref={hint(description)}
        disabled={!hasItems}
        onPress={rowPress(() => fold(item.foldKey))}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          line,
          {
            height,
            paddingHorizontal: 10,
            borderRadius: 8,
            gap: 8,
            backgroundColor: pressed || hovered ? c.surface2 : ink.field,
            borderWidth: 1,
            borderColor: ink.fieldBorder,
          },
        ]}
      >
        <Icon
          name={online ? "Server" : "CloudOff"}
          size={15}
          color={active && online ? ink.work : c.foregroundMuted}
        />
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            fontSize: fontSize?.base ?? 14,
            fontWeight: "600",
            color: online ? ink.text : ink.detail,
          }}
        >
          {label}
        </Text>
        <View
          style={{
            ...center,
            minWidth: 19,
            paddingHorizontal: 5,
            borderRadius: 6,
            backgroundColor: ink.selectedTab,
          }}
        >
          <Text
            numberOfLines={1}
            style={[numbers, { fontSize: fontSize?.sm ?? 12, color: c.foregroundMuted }]}
          >
            {projects}
          </Text>
        </View>
        <View style={flex} />
        {status ? (
          <Text
            numberOfLines={1}
            style={{
              color: online ? ink.approval : ink.detail,
              fontSize: fontSize?.sm ?? 12,
              flexShrink: 0,
            }}
          >
            {status}
          </Text>
        ) : null}
        {hasItems ? <Disclosure view={view} expanded={expanded} /> : null}
      </Pressable>
    </View>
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
  const origin = source ? host + " · " + label : host;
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
            iconRevision={project?.iconRevision}
            label={title}
            iconKey={iconKey}
            sharedIconKey={item.sharedIconKey}
            host={multi ? host : ""}
            legacyIconKey={item.legacyIconKey}
            source={source}
            editing={editing}
            setEditing={setEditing}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          ref={hint(title + " · " + origin)}
          accessibilityLabel={[title, origin, !online && "离线"].filter(Boolean).join(" · ")}
          onPress={rowPress(() => fold(item.foldKey))}
          onLongPress={menu}
          style={[line, flex, { height, paddingRight: group || compact ? 10 : 28 }]}
        >
          {source ? (
            <View style={[center, { width: compact ? 44 : 34 }]}>
              <Icon name="Folder" size={14} color={c.foregroundMuted} />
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
            <Disclosure view={view} expanded={expanded} />
            {pinned && (!group || !expanded) ? (
              <View style={{ width: 12, flexShrink: 0 }}>
                <Icon name="Pin" size={12} color={c.accent} />
              </View>
            ) : null}
          </View>
          {!online && !multi ? (
            <Text
              numberOfLines={1}
              style={{ fontSize: size, marginLeft: 4, color: c.foregroundMuted }}
            >
              离线
            </Text>
          ) : null}
        </Pressable>
        {!group && hover && online ? (
          <Pressable
            ref={hint("在 " + title + " · " + origin + " 新建工作区")}
            testID="t3-new-workspace"
            accessibilityRole="button"
            accessibilityLabel={"在 " + title + " · " + origin + " 新建工作区"}
            onPress={rowPress(() => view.navigation.openProject(ref))}
            style={({ pressed }) => [
              center,
              {
                position: "absolute",
                right: 0,
                width: 28,
                height,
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
          suspendHover={editing}
          target={{
            ref,
            name: title,
            path: project.rootPath,
            host,
            online,
            pinned,
            editIcon,
            create: () => view.navigation.openProject(ref),
          }}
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
      return { label: "运行中", icon: null, color: ink.work };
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
  workspace?: WorkspaceTarget & { stats: boolean; unresolved: boolean };
}) {
  const { ref, pending, online, host, pinned } = item;
  const agent = useSessionInfo(ref);
  const { colors: c, fontSize } = view.theme;
  const ink = sidebarColors(c);
  const task = item.workspace?.context !== undefined;
  const merged = workspace && !task;
  const sizes = measure(view);
  const height = task ? sizes.task : sizes.height;
  const compact = touch(view);
  if (
    !agent ||
    (workspace &&
      (workspace.ref.id !== agent.workspaceId || workspace.ref.hostId !== agent.ref.hostId))
  )
    return <View style={{ height }} />;
  const active =
    view.active.agent?.key === ref.key ||
    (!view.active.agent && merged && view.active.workspace?.key === workspace.ref.key);
  const state = pending ? "permission" : activity(agent, online);
  const urgency = state === "permission" || workspace?.unresolved;
  const session = sessionTarget(agent, host, online, pinned, !!urgency);
  const { lastActivity, blockedReason } = session;
  // The project tree compresses a workspace and its only conversation
  // into a workspace row. A queue always presents individual conversations.
  const name = (merged && workspace.title) || session.name;
  const context = task
    ? [host, item.workspace?.context, workspace?.name !== name && workspace?.name]
        .filter(Boolean)
        .join(" · ")
    : "";
  const favorite = merged ? workspace.pinned : pinned;
  const {
    label: status,
    color,
    icon,
  } = badge(state, !task && !!workspace?.unresolved, item.retained, ink);
  // Unread already has a leading dot and a stronger title.
  const trailing = online && state !== "unread" ? status : undefined;

  return (
    <ActionRow view={view} target={merged ? { ...workspace, name } : session}>
      {(menu, hover) => (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          aria-current={active ? "page" : undefined}
          ref={hint(
            [
              name,
              merged ? "工作区" : "会话",
              agent.provider,
              context || host,
              status,
              lastActivity,
            ]
              .filter(Boolean)
              .join(" · "),
          )}
          accessibilityLabel={[
            name,
            merged ? "工作区" : "会话",
            status,
            favorite && "已置顶",
            agent.provider,
            context || host,
          ]
            .filter(Boolean)
            .join(" · ")}
          onLongPress={menu}
          onPress={rowPress(() => {
            onOpen(ref.key);
            view.navigation.openAgent(ref);
          })}
          style={({ pressed }) => [
            line,
            flex,
            {
              height,
              paddingLeft: workspace ? 0 : 17,
              // Keep titles stable when the archive shortcut appears.
              paddingRight: !merged && !compact && !blockedReason ? 30 : 10,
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
                backgroundColor:
                  view.active.workspace?.id === agent.workspaceId &&
                  view.active.workspace.hostId === ref.hostId
                    ? ink.work
                    : c.border,
              }}
            />
          ) : null}
          <View style={[center, { width: compact ? 44 : 34 }]}>
            {icon ? (
              <Icon name={icon} size={14} color={color} />
            ) : state === "running" ? (
              <RunningIndicator color={color} />
            ) : state === "unread" ? (
              <View style={{ width: 7, height: 7, backgroundColor: ink.unread, borderRadius: 4 }} />
            ) : favorite ? (
              <Icon name="Pin" size={13} color={c.accent} />
            ) : merged ? (
              <Icon name="Layers" size={14} color={c.foregroundMuted} />
            ) : showProvider ? (
              <ProviderIcon
                provider={agent.provider}
                hostId={ref.hostId}
                size={15}
                color={active ? c.foreground : c.foregroundMuted}
              />
            ) : null}
          </View>
          <View style={[flex, { gap: 2 }]}>
            <Text
              numberOfLines={1}
              style={{
                fontSize: fontSize?.base ?? 14,
                fontWeight: active || state === "unread" ? "500" : "400",
                color: active || state === "unread" || urgency ? ink.text : ink.normal,
              }}
            >
              {name}
            </Text>
            {context ? (
              <Text numberOfLines={1} style={{ color: ink.detail, fontSize: fontSize?.sm ?? 12 }}>
                {context}
              </Text>
            ) : null}
          </View>
          {workspace?.stats ? <GitStat view={view} diff={workspace.diff} /> : null}
          {trailing ? (
            <Text numberOfLines={1} style={{ marginLeft: 8, fontSize: fontSize?.sm ?? 12, color }}>
              {trailing}
            </Text>
          ) : null}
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
  cleanup,
  remove,
  archived,
  onOpen,
  showProvider,
  single = item.single,
}: Omit<Props, "item" | "multi"> & { item: Group; single?: Session }) {
  const { ref, host, pinned, online, unresolved, expanded, hasChildren, count, visibleCount } =
    item;
  const workspace = useWorkspace(ref);
  const { colors: c, fontSize } = view.theme;
  const ink = sidebarColors(c);
  const sizes = measure(view);
  const height = item.context !== undefined ? sizes.task : sizes.height;
  const compact = touch(view);
  if (!workspace) return <View style={{ height }} />;
  const name = workspace.title || workspace.name;
  const target: WorkspaceTarget = {
    ref,
    path: workspace.directory,
    name,
    title: workspace.title ?? null,
    archiveBlocked: workspace.archivingAt
      ? "主机正在归档此工作区"
      : unresolved || ["running", "waiting", "needs_input"].includes(workspace.indicator)
        ? "工作区仍有任务或输入请求，请先处理"
        : undefined,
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
    sessionIds: item.sessionIds,
    remove: item.context === undefined ? () => remove(ref) : undefined,
    archived: () => archived(ref),
    cleanup: (label) =>
      cleanup({
        ref,
        sessionIds: item.sessionIds,
        host,
        name: label,
        count,
        visibleCount,
        identity: {
          hostId: ref.hostId,
          workspaceId: ref.id,
          path: workspace.directory,
          worktree: workspace.kind === "worktree",
        },
      }),
  };
  if (single)
    return (
      <Conversation
        item={single}
        view={view}
        onOpen={onOpen}
        showProvider={showProvider}
        workspace={{ ...target, stats: item.stats, unresolved }}
      />
    );
  const inWorkspace = view.active.workspace?.key === ref.key;
  const current = inWorkspace && (!view.active.agent || !expanded || !hasChildren);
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

  const details = (
    <>
      {status ? (
        <Text
          numberOfLines={1}
          style={{ maxWidth: "40%", marginLeft: 4, fontSize: fontSize?.sm ?? 12, color: textColor }}
        >
          {status}
        </Text>
      ) : null}
      {item.stats ? <GitStat view={view} diff={workspace.diffStat} /> : null}
      {hasChildren && visibleCount ? (
        <Text
          numberOfLines={1}
          style={{ ...numbers, marginLeft: 8, fontSize: fontSize?.sm ?? 12, color: ink.detail }}
        >
          {visibleCount > 99 ? "99+" : visibleCount}
        </Text>
      ) : null}
    </>
  );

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
              paddingRight: 10,
              backgroundColor: current
                ? ink.active
                : hover || inWorkspace
                  ? ink.hover
                  : "transparent",
            },
          ]}
        >
          {current ? <Outline color={ink.outline} /> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: current }}
            aria-current={current ? "page" : undefined}
            ref={hint([name, host].join(" · "))}
            accessibilityLabel={[name, host, status, visibleCount + " 个会话"]
              .filter(Boolean)
              .join(" · ")}
            onLongPress={menu}
            onPress={rowPress(() => view.navigation.openWorkspace(ref))}
            style={[line, { height, minWidth: 0, flexShrink: 1, flexGrow: hasChildren ? 0 : 1 }]}
          >
            <View style={[center, { width: compact ? 44 : 34 }]}>
              {online && !expanded && workspace.indicator === "running" && !unresolved ? (
                <RunningIndicator color={ink.work} />
              ) : pinned ? (
                <Icon name="Pin" color={c.accent} size={12} />
              ) : (
                <Icon name="Layers" size={14} color={c.foregroundMuted} />
              )}
            </View>
            <View style={{ flexShrink: 1, flexGrow: hasChildren ? 0 : 1, minWidth: 0, gap: 2 }}>
              <Text
                numberOfLines={1}
                style={{
                  fontSize: fontSize?.base ?? 14,
                  color: hasChildren ? ink.text : ink.normal,
                  fontWeight: "500",
                }}
              >
                {name}
              </Text>
              {item.context !== undefined ? (
                <Text numberOfLines={1} style={{ color: ink.detail, fontSize: fontSize?.sm ?? 12 }}>
                  {[host, item.context].filter(Boolean).join(" · ")}
                </Text>
              ) : null}
            </View>
            {!hasChildren ? details : null}
          </Pressable>
          {hasChildren ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={(expanded ? "折叠" : "展开") + name}
              accessibilityState={{ expanded }}
              onPress={rowPress(() => fold(ref.key))}
              onLongPress={menu}
              style={[line, { height, flexGrow: 1 }]}
            >
              <View style={[line, { minWidth: compact ? 34 : 23, paddingLeft: 5, flexGrow: 1 }]}>
                <Disclosure view={view} expanded={expanded} />
              </View>
              {details}
            </Pressable>
          ) : null}
        </View>
      )}
    </ActionRow>
  );
}

export function SidebarRow({
  item,
  view,
  rename,
  cleanup,
  remove,
  archived,
  fold,
  onOpen,
  showProvider,
  multi,
}: Props) {
  if (item.kind === "host") return <HostRow item={item} view={view} fold={fold} />;
  if (item.kind === "project" || item.kind === "source")
    return <Project item={item} view={view} fold={fold} multi={multi} />;
  const actions = { view, fold, rename, cleanup, remove, archived, onOpen, showProvider };
  if (item.kind === "workspace") return <Workspace item={item} {...actions} />;
  if (item.workspace) return <Workspace item={item.workspace} single={item} {...actions} />;
  return <Conversation item={item} view={view} onOpen={onOpen} showProvider={showProvider} />;
}
