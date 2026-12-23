import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Pressable, View, Text, useWindowDimensions } from "react-native";
import {
  useComposer,
  useComposers,
  useAgent,
  useAgents,
  useHosts,
  useWorkspace,
  type PluginComposer,
  type PluginClientContext,
  type PluginComposerItemProps,
  type PluginComposerPillItemProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import {
  Action,
  ComposerPill,
  Icon,
  ProviderIcon,
  Modal,
  ScrollView,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { flex, row, type Theme } from "./Changes";
import { appendTemplate, applyModel, currentModel, discovering, matches } from "./models";
import { accentInk } from "./palettes";
import { sourceName, useScope, type Scope } from "./scope";
import { Choice, Conversations, Models, Note, Templates, type Model } from "./SwitcherRows";
import { useModelCatalog } from "./useModelCatalog";
import { fieldOutline } from "./web";

type Host = PluginComposerItemProps;
type Target = {
  agentId: string;
  workspace: WorkspaceRef;
  needsInput: boolean;
  getComposer: (id: string) => PluginComposer | undefined;
};
type Page = "会话" | "模型" | "任务模板";
type Picker = Host & {
  close: () => void;
  composer: PluginComposer;
  target?: Target;
  scope?: Scope;
  lock: RefObject<boolean>;
  draftOwner?: RefObject<boolean>;
  first: Page;
  tabs: Page[];
};
type Draft = Host & { starter: boolean; switcher: boolean };

export function SwitchPill({
  openPopover,
  client,
}: PluginComposerPillItemProps & { client: PluginClientContext }) {
  return (
    <ComposerPill
      label="会话与模型"
      title="切换会话或模型"
      icon="ArrowLeftRight"
      onPress={() => openPopover((props) => <Running {...props} client={client} />)}
    />
  );
}

function Running({
  agentId,
  workspaceId,
  client,
  ...props
}: Host & {
  agentId: string;
  workspaceId: string;
  client: PluginClientContext;
  close: () => void;
}) {
  const [composer] = useComposers({ agentId });
  const lock = useRef(false);
  const hosts = useHosts();
  const host = hosts.find((h) => h.serverId === props.host.id);
  const workspace = useWorkspace(workspaceId, (w) => ({
    ref: w.ref,
    name: w.title || w.name,
    branch: w.branch,
    directory: w.directory,
    needsInput: w.indicator === "needs_input",
  }));
  const agent = useAgent(agentId, (a) => ({ cwd: a.cwd, workspace: a.workspace.key }));
  const agents = useAgents({
    hosts: [props.host.id],
    where: (a) => !a.background && a.workspace.id === workspaceId,
  });
  if (host && host.status !== "online")
    return <Note theme={props.theme} text="主机离线，重新连接后再试" />;
  if (
    !composer ||
    !workspace ||
    workspace.ref.hostId !== props.host.id ||
    agent?.workspace !== workspace.ref.key
  )
    return <Note theme={props.theme} text="当前会话不可用" />;
  return (
    <Chooser
      {...props}
      key={JSON.stringify([workspace.ref.key, agentId])}
      first={agents.length > 1 ? "会话" : "模型"}
      tabs={["会话", "模型"]}
      lock={lock}
      target={{
        agentId,
        workspace: workspace.ref,
        needsInput: workspace.needsInput,
        getComposer: (id) => client.composers({ agentId: id })[0],
      }}
      composer={composer}
      scope={{
        key: workspace.ref.key,
        name: workspace.name || "",
        branch: workspace.branch,
        directory: agent.cwd || workspace.directory || undefined,
      }}
    />
  );
}

export function DraftChoice(props: Draft) {
  const composer = useComposer();
  const scope = useScope(composer.context, props.host.id);
  if (composer.context === "agent") return null;
  // A host, project or workspace change cancels a preview before the new
  // composer is ever rendered with the previous selection.
  return (
    <DraftActions
      key={JSON.stringify([
        props.host.id,
        composer.context,
        scope?.key,
        scope?.directory,
        scope?.worktree,
        scope?.branch,
        props.starter,
        props.switcher,
      ])}
      {...props}
      composer={composer}
      scope={scope}
    />
  );
}

function DraftActions({
  starter,
  switcher,
  composer,
  scope,
  ...props
}: Draft & {
  composer: PluginComposer;
  scope?: Scope;
}) {
  const [first, open] = useState<Page | null>(null);
  const lock = useRef(false);
  const connection = useHosts().find((h) => h.serverId === props.host.id);
  const offline = !!connection && connection.status !== "online";
  // Selecting a provider can move the toolbar into Paseo’s overflow menu.
  // The modal disappears but the keyed composer still owns the selection.
  const draftOwner = useRef(false);
  useLayoutEffect(() => {
    draftOwner.current = !offline;
    if (offline) open(null);
    return () => {
      draftOwner.current = false;
    };
  }, [offline]);
  const both = starter && switcher;
  const split = both && props.layout.compact;
  const tabs: Page[] = both
    ? split
      ? ["模型", "任务模板"]
      : ["任务模板", "模型"]
    : [starter ? "任务模板" : "模型"];
  const title = both ? "新会话助手" : starter ? "任务模板" : "服务商与模型";
  const actions = (
    <>
      <View testID="t3-draft-picker">
        <Action
          disabled={offline}
          title={split ? "服务商与模型" : title}
          icon={split || !starter ? "Layers" : "Sparkles"}
          onPress={() => open(split || !starter ? "模型" : "任务模板")}
        />
      </View>
      {split ? (
        <View testID="t3-draft-templates">
          <Action
            title="任务模板"
            icon="Sparkles"
            disabled={offline}
            onPress={() => open("任务模板")}
          />
        </View>
      ) : null}
    </>
  );
  const picker = first ? (
    <Chooser
      {...props}
      first={first}
      tabs={tabs}
      composer={composer}
      lock={lock}
      scope={scope}
      draftOwner={draftOwner}
      close={() => open(null)}
    />
  ) : null;
  // AgentSheetHome already owns the keyboard-aware SheetScrollView. Leave the
  // entire draft picker in that flow without an inner scroll area or height cap.
  if (props.layout.compact) {
    return (
      <View style={{ marginHorizontal: 4, gap: 8, paddingBottom: 8 }}>{picker ?? actions}</View>
    );
  }
  return (
    <>
      {actions}
      <Modal
        open={!!first}
        onOpenChange={(v) => {
          if (!v) open(null);
        }}
        title={title}
      >
        <Modal.Content contentContainerStyle={{ gap: 0, padding: 0 }}>{picker}</Modal.Content>
      </Modal>
    </>
  );
}

function Location({ theme, host, scope }: { theme: Theme; host: Host["host"]; scope?: Scope }) {
  const [expanded, toggle] = useState(false);
  const source = sourceName(useHosts(), host.id, host.label);
  const c = theme.colors;
  const caption = { fontSize: theme.fontSize?.sm ?? 12, color: c.foregroundMuted };
  const directory = scope?.directory;
  const title = [source, scope?.name, scope?.worktree ? "新工作树" : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <View style={{ paddingHorizontal: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={expanded ? "收起工作位置" : "查看工作位置"}
        onPress={() => toggle(!expanded)}
        hitSlop={4}
        style={[row, { minHeight: 32 }]}
      >
        <Icon name="Folder" size={15} color={c.foregroundMuted} />
        <Text numberOfLines={expanded ? undefined : 1} style={[caption, flex]}>
          {title}
        </Text>
        <Icon name={expanded ? "ChevronUp" : "ChevronDown"} size={14} color={c.foregroundMuted} />
      </Pressable>
      {expanded && directory ? (
        <Text selectable style={[caption, { paddingVertical: 4 }]}>
          {scope?.worktree ? "来源目录 · " : ""}
          {directory}
          {scope?.branch ? "\n" + (scope.worktree ? "基于 " : "分支 · ") + scope.branch : ""}
        </Text>
      ) : null}
      {!directory ? (
        <Text style={[caption, { color: c.statusWarning }]}>未获取到目录，使用主机范围的模型</Text>
      ) : null}
    </View>
  );
}

function Chooser(props: Picker) {
  const { target, host, theme, layout, composer, close, scope, lock, first, tabs } = props;
  const { provider, model } = composer.agent;
  const toast = useToast();
  const { height, width, fontScale } = useWindowDimensions();
  const [tab, switchTo] = useState<Page>(first);
  const [choice, preview] = useState<string>();
  const [browse, listServices] = useState(false);
  const [query, search] = useState("");
  const [focused, focus] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const c = theme.colors,
    size = theme.fontSize?.base ?? 14,
    sm = theme.fontSize?.sm ?? 12;
  const touch = layout.compact || layout.platform !== "web";
  const inline = !target && layout.compact;
  // Some keyboards resize the viewport, others cover it. Keep the tabs,
  // input and first result visible in both cases without shrinking tap targets.
  const tight = !!target && (height < 480 || (touch && (focused || !!query)));
  const ink = accentInk(c);
  const term = query.trim().toLowerCase();
  const selected = target ? provider : (choice ?? provider);
  const { entries, available, service, catalog, models, refresh } = useModelCatalog(
    host.id,
    scope?.directory,
    tab === "模型" ? selected : null,
    tab !== "任务模板",
    browse,
  );
  const showServices =
    tab === "模型" && !target && (browse || !selected || (!catalog.isPending && !service));
  // Inside the host sheet, the search field already labels the initial
  // provider list. Keep the separate header when it doubles as a back button.
  const shortSheet = inline && height < Math.max(600, size * 36);
  const shortLabels = inline && tabs.length > 1 && width - 98 < 13 * size * (fontScale || 1);
  function tabLabel(page: Page) {
    return !target && page === "模型" ? "服务商与模型" : page;
  }
  const compactSearch = tight || (shortSheet && showServices && !service);
  const location = !target ? <Location theme={theme} host={host} scope={scope} /> : null;
  const locationBelow = shortSheet && tab === "任务模板" && !!scope?.directory;
  const kind = showServices ? "服务商" : tab;
  const services = available.filter((p) => matches(term, p.label, p.provider));
  const current = selected === provider ? model : null;
  const refreshing = catalog.isFetching || (!showServices && models.isFetching);
  const reload = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="刷新服务商与模型"
      accessibilityState={{ busy: refreshing }}
      testID="t3-refresh"
      hitSlop={4}
      disabled={busy || refreshing}
      onPress={refresh}
      style={[
        row,
        { minHeight: touch ? 44 : 32, minWidth: touch ? 44 : 32, justifyContent: "center" },
      ]}
    >
      {!tight && (busy || refreshing) ? (
        <Text style={{ fontSize: sm, color: c.foregroundMuted }}>
          {busy ? "正在切换…" : "刷新中…"}
        </Text>
      ) : null}
      <Icon name="RefreshCw" size={15} color={c.foregroundMuted} />
    </Pressable>
  );
  const modelHint =
    tab === "模型" && target ? (
      <Text
        style={{ fontSize: sm, color: c.foregroundMuted, paddingHorizontal: 8, paddingVertical: 6 }}
      >
        如需更换服务商，请新建会话
      </Text>
    ) : null;
  function go(t: Page) {
    switchTo(t);
    listServices(false);
    search("");
  }

  const isCurrent = () => props.draftOwner?.current ?? mounted.current;
  async function perform(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await fn();
      if (isCurrent()) close();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "切换失败，请重试");
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function apply(m: Model) {
    if (!service || catalog.isError || models.isError)
      throw new Error("服务商暂不可用，请刷新后重试");
    if (currentModel(models.data ?? [], current) === m) return;
    await applyModel(composer, service.provider, m.id, isCurrent);
    if (isCurrent()) toast.show("已切换到 " + (m.label || m.id));
  }
  function insert(text: string) {
    if (lock.current) return;
    const prompt = appendTemplate(composer.prompt, text);
    try {
      composer.setPrompt(prompt);
    } catch {
      toast.error("草稿暂时不可编辑");
      return;
    }
    close();
    const end = prompt.length;
    void composer.focus({ selection: { start: end, end } }).catch(() => toast.show("已追加到草稿"));
  }
  function content() {
    if (tab === "任务模板") return <Templates theme={theme} insert={insert} />;
    if (tab === "会话" && target) {
      return (
        <Conversations
          workspace={target.workspace}
          needsInput={target.needsInput}
          current={target.agentId}
          theme={theme}
          profiles={entries}
          search={term}
          busy={busy}
          choose={(id) =>
            void perform(async () => {
              const other = target.getComposer(id);
              if (!other) throw new Error("该会话已不可用");
              await other.focus();
            })
          }
        />
      );
    }
    if (catalog.isPending) return <Note theme={theme} text="正在读取服务商…" />;
    if (catalog.isError)
      return (
        <Note theme={theme} text={"读取服务商失败 · " + catalog.error.message} retry={refresh} />
      );
    if (showServices) {
      if (!services.length)
        return (
          <Note
            theme={theme}
            text={
              term
                ? "没有匹配的服务商"
                : discovering(entries)
                  ? "正在发现服务商…"
                  : "暂无就绪的服务商"
            }
            retry={term ? undefined : refresh}
          />
        );
      return services.map((s) => (
        <Choice
          key={s.provider}
          theme={theme}
          hostId={host.id}
          provider={s.provider}
          title={s.label || s.provider}
          tail={s.provider === provider ? "当前" : undefined}
          next
          disabled={busy}
          onPress={() => {
            preview(s.provider);
            go("模型");
          }}
        />
      ));
    }
    if (!service) return <Note theme={theme} text="当前服务商尚未就绪" retry={refresh} />;
    if (models.isPending) return <Note text="正在读取模型…" theme={theme} />;
    if (models.isError)
      return <Note theme={theme} text={"读取模型失败 · " + models.error.message} retry={refresh} />;
    return (
      <Models
        key={service.provider}
        theme={theme}
        entries={models.data}
        current={current}
        pinned={service.shownModels}
        search={term}
        busy={busy}
        retry={refresh}
        choose={(m) => void perform(() => apply(m))}
      />
    );
  }

  return (
    <View
      style={{
        paddingHorizontal: inline ? 0 : 12,
        paddingVertical: inline ? 0 : tight ? 4 : 12,
        gap: tight || shortSheet ? 4 : 7,
        flexShrink: inline ? 0 : 1,
        minHeight: 0,
        ...(target ? { maxHeight: Math.min(436, Math.max(184, height - 150)) } : {}),
      }}
    >
      {tabs.length > 1 || inline ? (
        <View style={[row, { gap: 2, padding: 3, borderRadius: 11, backgroundColor: c.surface1 }]}>
          {tabs.map((t) => (
            <Pressable
              key={t}
              accessibilityRole="tab"
              accessibilityLabel={tabLabel(t)}
              aria-selected={tab === t}
              accessibilityState={{ selected: tab === t }}
              disabled={busy}
              testID={!target && t === "模型" ? "t3-open-models" : "t3-switch-" + t}
              onPress={() => go(t)}
              style={[
                row,
                flex,
                {
                  gap: 6,
                  minHeight: touch ? 44 : 34,
                  borderRadius: 8,
                  justifyContent: "center",
                  backgroundColor: t === tab ? c.surface2 : "transparent",
                },
              ]}
            >
              <Text
                style={{
                  fontWeight: t === tab ? "600" : "500",
                  fontSize: size,
                  color: t === tab ? c.foreground : c.foregroundMuted,
                }}
              >
                {shortLabels ? (t === "任务模板" ? "模板" : t) : tabLabel(t)}
              </Text>
            </Pressable>
          ))}
          {inline ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="收起选择器"
              disabled={busy}
              testID="t3-collapse-picker"
              onPress={close}
              style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="ChevronUp" size={17} color={c.foregroundMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {!locationBelow ? location : null}
      {tab === "模型" && !compactSearch ? (
        <View style={[row, { paddingHorizontal: 6 }]}>
          <Pressable
            testID="t3-switch-服务商"
            disabled={!!target || busy || !service}
            accessibilityRole={target || !service ? "text" : "button"}
            accessibilityLabel={
              target || !service ? undefined : showServices ? "返回模型" : "切换服务商"
            }
            onPress={() => {
              listServices(!browse);
              search("");
            }}
            style={[row, flex, { minHeight: touch ? 44 : 32 }]}
          >
            {showServices && service ? (
              <Icon name="ChevronLeft" size={16} color={ink} />
            ) : selected && !showServices ? (
              <ProviderIcon
                hostId={host.id}
                provider={selected}
                size={16}
                color={c.foregroundMuted}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={{ flexShrink: 1, fontWeight: "600", fontSize: size, color: c.foreground }}
            >
              {showServices
                ? service
                  ? "返回模型"
                  : "选择服务商"
                : service?.label || selected || "模型"}
            </Text>
            {!target && service && !showServices ? (
              <Icon name="ChevronDown" size={15} color={c.foregroundMuted} />
            ) : null}
          </Pressable>
          {reload}
        </View>
      ) : null}
      {tab !== "任务模板" ? (
        <View style={[row, { gap: 4 }]}>
          <View
            style={[
              row,
              flex,
              {
                backgroundColor: c.surface1,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: focused ? c.accent : "transparent",
                paddingHorizontal: 10,
              },
            ]}
          >
            {tight && tab === "模型" && selected ? (
              <ProviderIcon
                hostId={host.id}
                provider={selected}
                size={16}
                color={c.foregroundMuted}
              />
            ) : (
              <Icon name="Search" color={c.foregroundMuted} size={16} />
            )}
            <TextInput
              testID="t3-switch-search"
              autoCapitalize="none"
              autoCorrect={false}
              value={query}
              onFocus={() => focus(true)}
              onBlur={() => focus(false)}
              onChangeText={search}
              accessibilityLabel={"搜索" + kind}
              accessibilityHint={
                tight && tab === "模型" ? service?.label || selected || undefined : undefined
              }
              placeholder={"搜索" + kind}
              placeholderTextColor={c.foregroundMuted}
              style={[
                fieldOutline,
                flex,
                {
                  padding: 0,
                  minHeight: touch ? 42 : 34,
                  color: c.foreground,
                  fontSize: size,
                },
              ]}
            />
            {query ? (
              <Pressable
                accessibilityLabel="清空"
                accessibilityRole="button"
                hitSlop={10}
                onPress={() => search("")}
              >
                <Icon name="X" color={c.foregroundMuted} size={16} />
              </Pressable>
            ) : null}
          </View>
          {compactSearch && tab === "模型" ? reload : null}
        </View>
      ) : null}
      {target ? (
        <ScrollView
          key={tab}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          style={{ flexShrink: 1, minHeight: 0, height: touch ? 228 : 255 }}
          contentContainerStyle={{ gap: 2, paddingBottom: 3 }}
        >
          {!tight ? modelHint : null}
          {content()}
          {tight ? modelHint : null}
        </ScrollView>
      ) : (
        <View style={{ gap: 2 }}>
          {tab === "模型" && !showServices && selected !== provider && provider ? (
            <Text
              style={{
                fontSize: sm,
                color: c.foregroundMuted,
                paddingHorizontal: 8,
                paddingVertical: 6,
              }}
            >
              选择模型后才会切换服务商
            </Text>
          ) : null}
          {content()}
        </View>
      )}
      {locationBelow ? location : null}
    </View>
  );
}
