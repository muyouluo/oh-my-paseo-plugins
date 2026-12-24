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
import { ActionRow, rowPress, type WorkspaceTarget } from "./Actions";
import { ProjectMark } from "./ProjectMark";
import { aliasKey } from "./navigation";
import { activity, activityTime, archiveBlockedReason } from "./status";
import {
  projectHostLabel,
  type Entry,
  type Group,
  type ProjectEntry,
  type Session,
} from "./entries";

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
// share a leading axis and a right edge for status and counts.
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
  const activeHost = view.active.agent?.hostId ?? view.active.workspace?.hostId;
  const showHost = projectHostLabel(item, activeHost, multi);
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
          {showHost ? (
            <Text
              numberOfLines={1}
              style={{ maxWidth: "32%", marginLeft: 4, fontSize: size, color: c.foregroundMuted }}
            >
              {showHost}
            </Text>
          ) : null}
          {!online ? (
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
  const {
    label: status,
    color,
    icon,
  } = badge(state, !!item.single?.unresolved, item.retained, ink);
  const lastActivity = activityTime(agent.lastActivityAt);
  // Unread already has a leading dot and a stronger title.
  const trailing = online && state !== "unread" ? status : undefined;
  const blockedReason = archiveBlockedReason(agent, online, !!urgency);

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
        provider: agent.provider,
        lastActivity,
        blockedReason,
      }}
    >
      {(menu, hover) => (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          aria-current={active ? "page" : undefined}
          ref={hint([name, agent.provider, host, status, lastActivity].filter(Boolean).join(" · "))}
          accessibilityLabel={[name, status, favorite && "已置顶", agent.provider, host]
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
              paddingRight: !compact && !blockedReason ? 30 : 10,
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
      {online && !count && !status ? (
        <Text style={{ marginLeft: 8, fontSize: fontSize?.sm ?? 12, color: ink.detail }}>
          无会话
        </Text>
      ) : null}
      {visibleCount ? (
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
              backgroundColor: current ? ink.active : hover ? ink.hover : "transparent",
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
              {pinned ? (
                <Icon name="Pin" color={c.accent} size={12} />
              ) : (
                <Icon name="Layers" size={14} color={c.foregroundMuted} />
              )}
            </View>
            <Text
              numberOfLines={1}
              style={{
                flexShrink: 1,
                flexGrow: hasChildren ? 0 : 1,
                fontSize: fontSize?.base ?? 14,
                color: hasChildren ? ink.text : ink.normal,
                fontWeight: "500",
              }}
            >
              {name}
            </Text>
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

export function SidebarRow({ item, view, rename, fold, onOpen, showProvider, multi }: Props) {
  if (item.kind === "project" || item.kind === "source")
    return <Project item={item} view={view} fold={fold} multi={multi} />;
  const actions = { view, fold, rename, onOpen, showProvider };
  if (item.kind === "workspace") return <Workspace item={item} {...actions} />;
  if (item.single) return <Workspace item={item.single} single={item} {...actions} />;
  return <Conversation item={item} view={view} onOpen={onOpen} showProvider={showProvider} />;
}
