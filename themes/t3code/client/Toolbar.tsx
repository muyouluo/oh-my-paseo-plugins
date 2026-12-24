import { sidebarColors } from "./palettes";
import { fieldOutline, hint } from "./web";
import { useRef, useState } from "react";
import { DesktopMenu, type Anchor } from "./DesktopMenu";
import { View, Text, Pressable } from "react-native";
import {
  useAgent,
  useSettings,
  useWorkspace,
  type AgentRef,
  type WorkspaceRef,
  type PluginSidebarViewProps,
} from "@getpaseo/plugin/client";
import { Icon, TextInput, Modal, useToast } from "@getpaseo/plugin/client/ui";
import { preferences, sortOptions } from "./Preferences";
import { displayTitle } from "./navigation";
import type { Host } from "./entries";

export const filters = ["全部", "运行中", "待处理"] as const;
export type Filter = (typeof filters)[number];
const line = { flexDirection: "row", alignItems: "center" } as const;
const flex = { flex: 1, minWidth: 0 };
type Removed = { ref: WorkspaceRef; host: string; single?: AgentRef };
type Props = {
  view: PluginSidebarViewProps;
  term: string;
  filter: Filter;
  counts: number[];
  retainedCount: number;
  hostId: string | null;
  hosts: Host[];
  removed: Removed[];
  restore: (ref: WorkspaceRef) => Promise<void>;
  hostFold?: { collapsed: boolean; toggle: () => void };
  onSearch: (v: string) => void;
  onFilter: (v: Filter) => void;
  onHost: (v: string | null) => void;
};

function SingleTitle({ agent, fallback }: { agent: AgentRef; fallback: string }) {
  const title = useAgent(agent, displayTitle);
  return <>{title || fallback}</>;
}

function RestoreWorkspace({
  item,
  view,
  restore,
}: Pick<Props, "view" | "restore"> & { item: Removed }) {
  const workspace = useWorkspace(item.ref);
  const { colors: c, fontSize } = view.theme;
  const toast = useToast();
  const [busy, working] = useState(false);
  if (!workspace) return null;
  const detail = [item.host, workspace.projectDisplayName, workspace.branch]
    .filter(Boolean)
    .join(" · ");
  const label = "恢复到侧栏 · " + detail + " · " + (workspace.title || workspace.name);
  return (
    <Pressable
      ref={hint(label + " · " + workspace.directory)}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      onPress={async () => {
        working(true);
        try {
          await restore(item.ref);
        } catch {
          toast.error("未能恢复工作区，请重试");
        } finally {
          working(false);
        }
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
        line,
        {
          gap: 8,
          minHeight: 48,
          paddingHorizontal: 10,
          borderRadius: 8,
          backgroundColor: pressed || hovered || focused ? c.surface2 : "transparent",
        },
      ]}
    >
      <View style={flex}>
        <Text numberOfLines={1} style={{ color: c.foreground, fontSize: fontSize?.base ?? 14 }}>
          {workspace.title ||
            (item.single ? (
              <SingleTitle agent={item.single} fallback={workspace.name} />
            ) : (
              workspace.name
            ))}
        </Text>
        <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: fontSize?.sm ?? 12 }}>
          {detail}
        </Text>
      </View>
      <Text style={{ color: sidebarColors(c).work, fontSize: fontSize?.sm ?? 12 }}>
        {busy ? "恢复中" : "恢复"}
      </Text>
    </Pressable>
  );
}

export function Toolbar({
  view,
  term,
  filter,
  counts,
  retainedCount,
  hosts,
  removed,
  restore,
  hostFold,
  hostId,
  onSearch,
  onFilter,
  onHost,
}: Props) {
  const [options, showOptions] = useState<Anchor | null>(null);
  const button = useRef<View>(null);
  const [focused, focus] = useState(false);
  const state = useSettings(preferences);
  const toast = useToast();
  const { colors: c, fontSize } = view.theme;
  const ink = sidebarColors(c);
  const touch = view.layout.compact || view.layout.platform !== "web";
  const size = fontSize?.base ?? 14;
  const sm = fontSize?.sm ?? 12;
  const h = Math.max(touch ? 44 : 34, Math.ceil(size * 1.95));
  const filtered = !!term.trim() || !!hostId;
  const host = hosts.find((h) => h.id === hostId);
  const [width, setWidth] = useState(300);
  const compactNumbers = width < size * 18;
  const tabFont = Math.min(Math.max(12, size - 1), Math.max(12, Math.floor((width - 14) / 14)));
  function openOptions() {
    if (touch) return showOptions({ x: 0, y: 0 });
    button.current?.measureInWindow((x, y, w, h) =>
      showOptions({ x: x + w, y: y + h + 5, alignEnd: true }),
    );
  }
  async function setOrder(projectOrder: "created" | "name") {
    if (state.status !== "ready" || state.saving) return;
    if (
      state.values.projectOrder !== projectOrder &&
      !(await state.save({ ...state.values, projectOrder }, state.revision))
    ) {
      toast.error("未能保存排序，请重试");
      void state.reload();
      return;
    }
    showOptions(null);
  }
  function choice(
    key: string,
    label: string,
    selected: boolean,
    choose: () => void,
    icon: string,
    subtitle?: string,
  ) {
    return (
      <Pressable
        key={key}
        accessibilityRole="radio"
        aria-checked={selected}
        accessibilityState={{ checked: selected }}
        onPress={choose}
        style={({
          pressed,
          hovered,
          focused,
        }: {
          pressed: boolean;
          hovered?: boolean;
          focused?: boolean;
        }) => [
          line,
          {
            minHeight: touch ? 46 : 34,
            gap: 10,
            paddingHorizontal: 10,
            borderRadius: 8,
            backgroundColor: pressed || hovered || focused ? c.surface2 : "transparent",
          },
        ]}
      >
        <Icon name={icon} size={16} color={c.foregroundMuted} />
        <View style={flex}>
          <Text numberOfLines={1} style={{ color: c.foreground, fontSize: size }}>
            {label}
          </Text>
          {subtitle ? (
            <Text style={{ color: c.foregroundMuted, fontSize: sm }}>{subtitle}</Text>
          ) : null}
        </View>
        {selected ? <Icon name="Check" size={17} color={c.accent} /> : null}
      </Pressable>
    );
  }
  const heading = {
    color: c.foregroundMuted,
    fontSize: sm,
    paddingHorizontal: 10,
    paddingVertical: 5,
  };
  const choices = options ? (
    <>
      <View
        style={[
          line,
          {
            marginHorizontal: 4,
            marginVertical: 4,
            paddingLeft: 10,
            gap: 6,
            borderWidth: 1,
            borderRadius: 8,
            borderColor: focused ? c.accent : ink.fieldBorder,
            backgroundColor: ink.field,
          },
        ]}
      >
        <Icon name="ListFilter" size={15} color={c.foregroundMuted} />
        <TextInput
          accessibilityLabel="按关键词筛选当前列表"
          placeholder="分支、模型、别名…"
          placeholderTextColor={c.foregroundMuted}
          value={term}
          onChangeText={onSearch}
          onFocus={() => focus(true)}
          onBlur={() => focus(false)}
          onSubmitEditing={() => showOptions(null)}
          returnKeyType="done"
          autoCorrect={false}
          autoCapitalize="none"
          style={[
            flex,
            fieldOutline,
            { height: h, fontSize: size, padding: 0, color: c.foreground },
          ]}
        />
        {term ? (
          <Pressable
            accessibilityLabel="完成筛选"
            accessibilityRole="button"
            onPress={() => showOptions(null)}
            style={{ width: h, height: h, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="Check" size={16} color={ink.work} />
          </Pressable>
        ) : null}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="项目排序">
        <Text style={heading}>项目排序 · 置顶优先</Text>
        {sortOptions.map((option) =>
          choice(
            option.value,
            option.label,
            (state.status === "ready" ? state.values.projectOrder : "created") === option.value,
            () => void setOrder(option.value),
            option.value === "name" ? "ArrowDownAZ" : "Clock",
          ),
        )}
      </View>
      {removed.length ? (
        <View style={{ paddingTop: 6, marginTop: 6, borderTopWidth: 1, borderColor: c.border }}>
          <Text style={heading}>已移除的工作区 · {removed.length}</Text>
          {removed.map((item) => (
            <RestoreWorkspace key={item.ref.key} view={view} item={item} restore={restore} />
          ))}
        </View>
      ) : null}
      {hosts.length > 1 ? (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="主机"
          style={{ paddingTop: 6, marginTop: 6, borderTopWidth: 1, borderColor: c.border }}
        >
          <View style={line}>
            <Text style={[heading, flex]}>主机</Text>
            {hostFold ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  hostFold.toggle();
                  showOptions(null);
                }}
                style={[line, { gap: 5, minHeight: h, paddingHorizontal: 10 }]}
              >
                <Icon
                  name={hostFold.collapsed ? "ChevronsUpDown" : "ChevronsDownUp"}
                  size={14}
                  color={c.foregroundMuted}
                />
                <Text style={{ color: c.foreground, fontSize: sm }}>
                  {hostFold.collapsed ? "全部展开" : "全部收起"}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {choice(
            "all",
            "全部主机",
            !hostId,
            () => {
              onHost(null);
              showOptions(null);
            },
            "Layers",
          )}
          {hosts.map((h) =>
            choice(
              h.id,
              h.label,
              h.id === hostId,
              () => {
                onHost(h.id);
                showOptions(null);
              },
              "Server",
              h.online ? undefined : "离线",
            ),
          )}
        </View>
      ) : null}
    </>
  ) : null;
  return (
    <View style={{ gap: 3, paddingTop: 3, paddingBottom: 4 }}>
      <View style={[line, { gap: 4 }]}>
        <View
          accessibilityRole="tablist"
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={[line, flex, { backgroundColor: ink.field, borderRadius: 10, padding: 3, gap: 2 }]}
        >
          {filters.map((label, i) => {
            const selected = filter === label;
            const count = counts[i] ?? 0;
            const refresh = selected && retainedCount > 0;
            const description =
              label +
              (i ? " " + count : "") +
              (refresh ? "，已处理 " + retainedCount + " 条，再次点击移出已处理项" : "");
            const number = count > 99 ? "99+" : String(count);
            return (
              <Pressable
                key={label}
                accessibilityRole="tab"
                aria-selected={selected}
                accessibilityState={{ selected }}
                accessibilityLabel={description}
                ref={hint(description)}
                testID={"t3-tab-" + i}
                onPress={() => onFilter(label)}
                style={({ pressed }) => [
                  flex,
                  line,
                  {
                    flexGrow: i ? 1 : compactNumbers ? 0.76 : 1,
                    minHeight: touch ? 44 : Math.max(28, size * 1.75),
                    borderRadius: 7,
                    gap: compactNumbers ? 2 : 5,
                    justifyContent: "center",
                    backgroundColor: selected || pressed ? ink.selectedTab : "transparent",
                    borderWidth: 1,
                    borderColor: selected ? ink.outline : "transparent",
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{
                    color: selected ? ink.text : ink.normal,
                    fontSize: tabFont,
                    fontWeight: selected ? "600" : "400",
                    flexShrink: 1,
                  }}
                >
                  {label}
                </Text>
                {i > 0 && (count > 0 || refresh) ? (
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: Math.min(sm, tabFont),
                      fontWeight: "600",
                      fontVariant: ["tabular-nums"],
                      color: !count ? c.foregroundMuted : i === 2 ? ink.approval : ink.work,
                    }}
                  >
                    {number}
                  </Text>
                ) : null}
                {refresh && width / 3 > tabFont * (3.3 + number.length * 0.7) + 30 ? (
                  <Icon name="RefreshCw" size={12} color={ink.detail} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <View ref={button}>
          <Pressable
            ref={hint("筛选与排序")}
            testID="t3-filters"
            accessibilityRole="button"
            accessibilityLabel="筛选与排序"
            aria-expanded={!!options}
            accessibilityState={{ expanded: !!options }}
            onPress={openOptions}
            style={({ pressed }) => [
              line,
              {
                backgroundColor: pressed || filtered || options ? c.surface2 : "transparent",
                borderRadius: 9,
                height: h,
                width: touch ? 44 : 32,
                justifyContent: "center",
              },
            ]}
          >
            <Icon
              name="SlidersHorizontal"
              size={17}
              color={filtered ? ink.work : c.foregroundMuted}
            />
          </Pressable>
        </View>
      </View>
      {filtered ? (
        <View style={[line, { gap: 4 }]}>
          {host ? (
            <Pressable
              onPress={() => onHost(null)}
              accessibilityRole="button"
              accessibilityLabel="清除主机筛选"
              style={[line, flex, { paddingHorizontal: 8, gap: 6, minHeight: touch ? 44 : 28 }]}
            >
              <Icon name="Server" size={14} color={c.accent} />
              <Text numberOfLines={1} style={[flex, { fontSize: sm, color: ink.work }]}>
                {host.label}
              </Text>
              <Icon name="X" size={15} color={c.foregroundMuted} />
            </Pressable>
          ) : null}
          {term.trim() ? (
            <Pressable
              onPress={() => onSearch("")}
              accessibilityRole="button"
              accessibilityLabel={"清除关键词筛选 · " + term}
              style={[line, flex, { paddingHorizontal: 8, gap: 6, minHeight: touch ? 44 : 28 }]}
            >
              <Icon name="ListFilter" size={14} color={ink.work} />
              <Text numberOfLines={1} style={[flex, { fontSize: sm, color: ink.work }]}>
                {term}
              </Text>
              <Icon name="X" size={15} color={c.foregroundMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {options ? (
        touch ? (
          <Modal
            open
            title="筛选与排序"
            onOpenChange={(visible) => {
              if (!visible) showOptions(null);
            }}
          >
            <Modal.Content contentContainerStyle={{ padding: 14 }}>{choices}</Modal.Content>
          </Modal>
        ) : (
          <DesktopMenu view={view} anchor={options} close={() => showOptions(null)}>
            {choices}
          </DesktopMenu>
        )
      ) : null}
    </View>
  );
}
