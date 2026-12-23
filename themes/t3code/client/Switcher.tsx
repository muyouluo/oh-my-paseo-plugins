import { displayTitle } from "./navigation";
import { useScope } from "./scope";
import { applyModel, discovering, availableModels } from "./models";
import { useState, useRef, useEffect } from "react";
import { Pressable, View, Text } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  usePaseo,
  useComposer,
  useComposers,
  useAgent,
  useAgents,
  useWorkspace,
  type PluginComposer,
  type PluginClientContext,
  type PluginComposerItemProps,
  type PluginComposerPillItemProps,
  type AgentRef,
} from "@getpaseo/plugin/client";
import {
  ComposerPill,
  Icon,
  ProviderIcon,
  Modal,
  ScrollView,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { flex, row, type Theme } from "./Changes";
import { timestamp } from "./status";

type Host = PluginComposerItemProps;
type Target = {
  agentId: string;
  workspaceId: string;
  getComposer: (id: string) => PluginComposer | undefined;
};
type Picker = Host & { close: () => void; composer: PluginComposer; target?: Target; cwd?: string };
type Tab = "会话" | "服务商" | "模型";
type Api = ReturnType<typeof usePaseo>;
type Provider = Awaited<ReturnType<Api["providers"]["snapshot"]>>["entries"][number];
type Model = NonNullable<Provider["models"]>[number];

export function SwitchPill({
  openPopover,
  agentId,
  workspaceId,
  client,
}: PluginComposerPillItemProps & { client: PluginClientContext }) {
  return (
    <ComposerPill
      label="会话与模型"
      title="切换会话或模型"
      icon="ArrowLeftRight"
      onPress={() =>
        openPopover((props) => (
          <Running
            {...props}
            target={{
              agentId,
              workspaceId,
              getComposer: (id) => client.composers({ agentId: id })[0],
            }}
          />
        ))
      }
    />
  );
}
function Running({ target, ...props }: Host & { target: Target; close: () => void }) {
  const [composer] = useComposers({ agentId: target.agentId });
  const directory = useWorkspace(target.workspaceId, (w) => w.directory);
  const cwd = useAgent(target.agentId, (a) => a.cwd) || directory;
  if (!composer)
    return (
      <Text style={{ padding: 16, color: props.theme.colors.foregroundMuted }}>当前会话不可用</Text>
    );
  return <Chooser {...props} target={target} composer={composer} cwd={cwd ?? undefined} />;
}

const templates = [
  ["了解项目", "请梳理当前项目的目录、入口和测试方式，先只读分析。"],
  ["审查更改", "请审查当前工作区的 Git 变更，按影响排序说明问题和建议。"],
  ["制定计划", "请先给出实施步骤、风险和验证方法，等我确认后再修改。"],
] as const;
export function DraftChoice({
  starter,
  switcher,
  ...props
}: Host & { starter: boolean; switcher: boolean }) {
  const composer = useComposer();
  const scope = useScope(composer.context, props.host.id);
  const toast = useToast();
  const [page, open] = useState<"start" | "models" | null>(null);
  if (composer.context === "agent") return null;
  const c = props.theme.colors;
  const compact = props.layout.compact;
  function insert(text: string) {
    try {
      const prompt = composer.prompt;
      composer.setPrompt(prompt + (prompt && !prompt.endsWith("\n") ? "\n" : "") + text);
      open(null);
      void composer.focus().catch(() => toast.show("已追加到草稿"));
    } catch {
      toast.error("草稿暂时不可编辑");
    }
  }
  const start = page === "start" && starter;
  const caption = starter ? "新会话助手" : "选择服务商与模型";
  return (
    <>
      <Pressable
        accessibilityRole="button"
        testID="t3-draft-picker"
        accessibilityLabel={caption}
        onPress={() => open(starter ? "start" : "models")}
        style={({ pressed }) => [
          row,
          {
            minHeight: compact ? 44 : 32,
            paddingHorizontal: 9,
            borderRadius: 8,
            backgroundColor: pressed ? c.surface2 : "transparent",
          },
        ]}
      >
        <Icon name={starter ? "Sparkles" : "Layers"} color={c.foregroundMuted} size={16} />
        {compact ? <Text style={{ color: c.foreground }}>{caption}</Text> : null}
      </Pressable>
      <Modal
        open={!!page}
        onOpenChange={(v) => {
          if (!v) open(null);
        }}
        title={start ? "新会话助手" : "选择服务商与模型"}
      >
        <Modal.Content
          scrollable={start}
          contentContainerStyle={start ? { gap: 10 } : { gap: 0, padding: 0 }}
        >
          {start ? (
            <>
              <Text style={{ color: c.foreground, fontWeight: "600" }}>
                {[props.host.label, scope?.name, scope?.branch].filter(Boolean).join(" · ")}
              </Text>
              <Text selectable style={{ color: c.foregroundMuted }}>
                {scope?.directory || "当前未获取到目录，模型选择使用主机范围"}
              </Text>
              {switcher ? (
                <Pressable
                  testID="t3-open-models"
                  accessibilityRole="button"
                  onPress={() => open("models")}
                  style={[row, { padding: 12, backgroundColor: c.surface1, borderRadius: 10 }]}
                >
                  <Icon name="Layers" size={16} color={c.accent} />
                  <Text style={[flex, { color: c.accent }]}>服务商与模型</Text>
                  <Text numberOfLines={1} style={{ maxWidth: "50%", color: c.foregroundMuted }}>
                    {composer.agent.model || composer.agent.provider}
                  </Text>
                  <Icon name="ChevronRight" size={15} color={c.foregroundMuted} />
                </Pressable>
              ) : null}
              <Text style={{ color: c.foregroundMuted, marginTop: 6 }}>追加到草稿，不会发送</Text>
              {templates.map(([name, text]) => (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  onPress={() => insert(text)}
                  style={{ padding: 12, borderRadius: 10, gap: 4, backgroundColor: c.surface1 }}
                >
                  <Text style={{ color: c.foreground, fontWeight: "600" }}>{name}</Text>
                  <Text style={{ color: c.foregroundMuted }}>{text}</Text>
                </Pressable>
              ))}
            </>
          ) : page === "models" && switcher ? (
            <Chooser
              key={scope?.directory ?? props.host.id}
              {...props}
              composer={composer}
              cwd={scope?.directory}
              close={() => open(null)}
            />
          ) : null}
        </Modal.Content>
      </Modal>
    </>
  );
}

function Choice({
  theme,
  provider,
  hostId,
  title,
  detail,
  selected,
  disabled,
  onPress,
  tail,
}: {
  theme: Theme;
  provider: string;
  hostId: string;
  title: string;
  detail?: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  tail?: string;
}) {
  const c = theme.colors,
    sm = theme.fontSize?.sm ?? 12;
  return (
    <Pressable
      accessibilityRole="button"
      aria-selected={selected}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        row,
        {
          gap: 10,
          minHeight: 54,
          paddingHorizontal: 10,
          paddingVertical: 9,
          borderRadius: 10,
          backgroundColor: selected ? c.accent + "18" : pressed ? c.surface2 : "transparent",
        },
      ]}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          backgroundColor: selected ? c.accent + "15" : c.surface1,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ProviderIcon
          hostId={hostId}
          provider={provider}
          size={18}
          color={selected ? c.accent : c.foregroundMuted}
        />
      </View>
      <View style={[flex, { gap: 3 }]}>
        <Text
          numberOfLines={2}
          style={{
            fontWeight: selected ? "600" : "500",
            color: c.foreground,
            fontSize: theme.fontSize?.base ?? 14,
          }}
        >
          {title}
        </Text>
        {detail ? (
          <Text numberOfLines={1} style={{ fontSize: sm, color: c.foregroundMuted }}>
            {detail}
          </Text>
        ) : null}
      </View>
      {tail ? (
        <Text numberOfLines={1} style={{ fontSize: sm, color: c.foregroundMuted }}>
          {tail}
        </Text>
      ) : null}
      {selected ? <Icon name="Check" color={c.accent} size={17} /> : null}
    </Pressable>
  );
}

function matches(search: string, ...parts: (string | null | undefined)[]) {
  return !search || parts.some((text) => text?.toLowerCase().includes(search));
}
function ThreadChoice({
  reference,
  profiles,
  selected,
  pick,
  theme,
  busy,
}: {
  reference: AgentRef;
  profiles: Provider[];
  selected: boolean;
  theme: Theme;
  busy: boolean;
  pick: (id: string) => void;
}) {
  const agent = useAgent(reference, (a) => ({
    provider: a.provider,
    title: displayTitle(a),
    model: a.model,
    last: a.lastActivityAt,
    status: a.status,
  }));

  if (!agent) return null;
  const { service, label } = describeModel(profiles, agent.provider, agent.model);
  return (
    <Choice
      theme={theme}
      provider={agent.provider}
      hostId={reference.hostId}
      title={agent.title || "新会话"}
      detail={[service, label].filter(Boolean).join(" · ")}
      tail={agent.status === "running" ? "运行中" : selected ? undefined : timestamp(agent.last)}
      disabled={busy}
      selected={selected}
      onPress={() => pick(reference.id)}
    />
  );
}

function describeModel(profiles: Provider[], provider: string, id?: string | null) {
  const profile = profiles.find((entry) => entry.provider === provider);
  return {
    service: profile?.label || provider,
    label: profile?.models?.find((m) => modelMatches(m, id ?? null))?.label || id,
  };
}

function Conversations({
  profiles,
  target,
  search,
  host,
  theme,
  busy,
  choose,
}: Host & {
  profiles: Provider[];
  target: Target;
  search: string;
  busy: boolean;
  choose: (id: string) => void;
}) {
  const agents = useAgents({
    hosts: [host.id],
    where: (a) =>
      a.workspace.id === target.workspaceId &&
      !a.background &&
      (matches(search, displayTitle(a), a.title, a.provider, a.model) ||
        matches(search, ...Object.values(describeModel(profiles, a.provider, a.model)))),
    orderBy: ["lastActivityAt", "desc"],
  });
  const ordered = [...agents].sort(
    (a, b) => Number(b.id === target.agentId) - Number(a.id === target.agentId),
  );
  return ordered.length ? (
    <>
      {ordered.map((ref) => (
        <ThreadChoice
          key={ref.key}
          reference={ref}
          profiles={profiles}
          selected={ref.id === target.agentId}
          pick={choose}
          theme={theme}
          busy={busy}
        />
      ))}
    </>
  ) : (
    <Note theme={theme} text="没有匹配的会话" />
  );
}

function Note({ theme, text, retry }: { theme: Theme; text: string; retry?: () => void }) {
  return (
    <View style={{ padding: 16, alignItems: "center", gap: 8 }}>
      <Text style={{ fontSize: theme.fontSize?.base ?? 14, color: theme.colors.foregroundMuted }}>
        {text}
      </Text>
      {retry ? (
        <Pressable accessibilityRole="button" onPress={retry} style={{ padding: 12 }}>
          <Text style={{ color: theme.colors.accent }}>重试</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function modelMatches(model: Model, id: string | null) {
  return !!id && (model.id === id || !!model.aliases?.includes(id));
}
function Models({
  host,
  theme,
  provider,
  cwd,
  search,
  current,
  entry,
  choose,
  busy,
}: Host & {
  provider: string;
  cwd?: string;
  search: string;
  current: string | null;
  entry?: Provider;
  choose: (model: Model) => void;
  busy: boolean;
}) {
  const api = usePaseo();
  const result = useQuery({
    queryKey: ["t3code", "models", host.id, provider, cwd],
    staleTime: 0,
    refetchOnMount: "always",
    retry: 1,
    queryFn: async () => {
      const response = await api.providers.listModels(provider, cwd ? { cwd } : undefined);
      return availableModels(response);
    },
  });
  const [expanded, expand] = useState(false);
  const selectable = result.data ?? [];
  const curated = new Set(entry?.shownModels);
  const picked = selectable.some((m) => curated.has(m.id));
  const preferred = (m: Model) =>
    modelMatches(m, current) || (picked ? curated.has(m.id) : !m.legacy);
  const primary = selectable.filter(preferred);
  const rest = selectable.length - primary.length;
  const shown = search
    ? selectable.filter((m) => matches(search, m.label, m.id, m.description, ...(m.aliases ?? [])))
    : primary.length && !expanded
      ? primary
      : selectable;
  const sorted = [...shown].sort(
    (a, b) =>
      Number(modelMatches(b, current)) - Number(modelMatches(a, current)) ||
      Number(preferred(b)) - Number(preferred(a)),
  );
  if (result.isPending || result.isFetching) return <Note text="正在读取模型…" theme={theme} />;
  if (result.isError)
    return (
      <Note
        text={"模型列表读取失败 · " + result.error.message}
        theme={theme}
        retry={() => void result.refetch()}
      />
    );
  if (!entry || entry.enabled === false || entry.status !== "ready")
    return <Note theme={theme} text="服务商尚未就绪，请刷新服务商列表" />;
  if (!shown.length)
    return (
      <Note
        text={search ? "没有匹配的模型" : "当前服务商未提供可切换的模型"}
        theme={theme}
        retry={search ? undefined : () => void result.refetch()}
      />
    );
  return (
    <>
      {sorted.map((m) => (
        <Choice
          key={m.id}
          theme={theme}
          provider={provider}
          hostId={host.id}
          title={m.label || m.id}
          detail={m.description || (m.label !== m.id ? m.id : undefined)}
          tail={
            m.contextWindowMaxTokens
              ? Math.round(m.contextWindowMaxTokens / 1000) + "k"
              : m.isDefault
                ? "默认"
                : undefined
          }
          selected={modelMatches(m, current)}
          disabled={busy}
          onPress={() => choose(m)}
        />
      ))}
      {!search && !!rest && !!primary.length ? (
        <Pressable
          accessibilityRole="button"
          style={[row, { justifyContent: "center", minHeight: 44 }]}
          onPress={() => expand(!expanded)}
        >
          <Text style={{ color: theme.colors.accent, fontSize: theme.fontSize?.sm ?? 12 }}>
            {expanded ? "收起更多模型" : "显示其他 " + rest + " 个模型"}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}
function Chooser(props: Picker) {
  const { target, host, theme, layout, composer, close, cwd } = props;
  const { provider, model } = composer.agent;
  const [revision, refresh] = useState(0);
  const api = usePaseo();
  const toast = useToast();
  const [tab, switchTo] = useState<Tab>(target ? "模型" : "服务商");
  const [choice, preview] = useState<string>();
  const [query, search] = useState("");
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const c = theme.colors,
    size = theme.fontSize?.base ?? 14,
    sm = theme.fontSize?.sm ?? 12;
  const selected = target ? provider : (choice ?? provider);
  const catalog = useQuery({
    queryKey: ["t3code", "services", host.id, cwd],

    retry: 1,
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: (q) =>
      discovering(q.state.data?.entries ?? []) && q.state.dataUpdateCount < 12 ? 2000 : false,
    queryFn: () => api.providers.snapshot(cwd ? { cwd } : undefined),
  });
  const { refetch } = catalog;
  const resolved = catalog.data?.cwd;
  useEffect(
    () =>
      api.providers.subscribe((update) => {
        if (update.cwd === resolved) void refetch({ cancelRefetch: false });
      }),
    [api, refetch, resolved],
  );
  const entries = catalog.data?.entries ?? [];
  const ready = entries.filter((p) => p.enabled !== false && p.status === "ready");
  const entry = entries.find((p) => p.provider === selected);
  const term = query.trim().toLowerCase();
  const services = ready.filter((p) => matches(term, p.label, p.provider));
  const tabs: Tab[] = target ? ["会话", "模型"] : ["服务商", "模型"];
  function go(t: Tab) {
    switchTo(t);
    search("");
  }
  async function perform(fn: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      await fn();
      close();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "切换失败，请重试");
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function apply(m: Model) {
    if (!selected) return;
    if (selected === provider && modelMatches(m, model)) return;
    if (catalog.isError || !entry || entry.enabled === false || entry.status !== "ready")
      throw new Error("服务商暂不可用，请刷新后重试");
    await applyModel(composer, selected, m.id);
    toast.show("已切换到 " + (m.label || m.id));
  }
  return (
    <View
      style={{
        padding: 12,
        gap: 10,
        flexShrink: 1,
        minHeight: 0,
        ...(target ? { maxHeight: layout.compact ? 410 : 452 } : { flex: 1 }),
        paddingHorizontal: 12,
      }}
    >
      <View style={[row, { gap: 2, padding: 3, borderRadius: 11, backgroundColor: c.surface1 }]}>
        {tabs.map((t) => (
          <Pressable
            key={t}
            accessibilityRole="tab"
            aria-selected={tab === t}
            accessibilityState={{ selected: tab === t }}
            disabled={busy}
            testID={"t3-switch-" + t}
            onPress={() => go(t)}
            style={[
              row,
              flex,
              {
                gap: 6,
                minHeight: layout.compact || layout.platform !== "web" ? 44 : 36,
                borderRadius: 8,
                justifyContent: "center",
                backgroundColor: t === tab ? c.surface2 : "transparent",
              },
            ]}
          >
            <Icon
              name={t === "会话" ? "MessagesSquare" : t === "模型" ? "Box" : "Layers"}
              color={t === tab ? c.accent : c.foregroundMuted}
              size={15}
            />
            <Text
              style={{
                fontWeight: "600",
                fontSize: size,
                color: t === tab ? c.foreground : c.foregroundMuted,
              }}
            >
              {t}
            </Text>
          </Pressable>
        ))}
      </View>
      <View
        style={[
          row,
          { borderWidth: 1, borderColor: c.border, borderRadius: 10, paddingHorizontal: 10 },
        ]}
      >
        <Icon name="Search" color={c.foregroundMuted} size={16} />
        <TextInput
          testID="t3-switch-search"
          autoCapitalize="none"
          autoCorrect={false}
          value={query}
          onChangeText={search}
          accessibilityLabel={"搜索" + tab}
          placeholder={"搜索" + tab}
          placeholderTextColor={c.foregroundMuted}
          style={[
            flex,
            {
              padding: 0,
              minHeight: layout.compact || layout.platform !== "web" ? 44 : 36,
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
      <View style={[row, { paddingHorizontal: 5 }]}>
        {tab === "模型" && selected ? (
          <ProviderIcon hostId={host.id} provider={selected} size={15} color={c.foregroundMuted} />
        ) : null}
        <Text numberOfLines={1} style={[flex, { fontSize: sm, color: c.foregroundMuted }]}>
          {busy
            ? "正在切换…"
            : tab === "模型"
              ? entry?.label || selected || "先选择服务商"
              : tab === "会话"
                ? "当前工作区"
                : cwd
                  ? "选择服务商，再选模型"
                  : "主机范围 · 选择服务商"}
        </Text>
        {tab !== "会话" ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="刷新服务商与模型"
            testID="t3-refresh"
            hitSlop={5}
            disabled={busy || catalog.isFetching}
            onPress={() => {
              refresh((n) => n + 1);
              void catalog.refetch();
            }}
            style={[row, { minHeight: layout.compact ? 38 : 30 }]}
          >
            <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
              {discovering(entries) ? "发现中…" : catalog.isFetching ? "刷新中…" : "刷新"}
            </Text>
            <Icon name="RefreshCw" size={14} color={c.accent} />
          </Pressable>
        ) : null}
      </View>
      {!target && !cwd && tab === "模型" ? (
        <Text style={{ color: c.statusWarning, fontSize: sm }}>未获得项目目录，显示主机模型</Text>
      ) : null}
      <ScrollView
        key={tab}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        style={{
          flexShrink: 1,
          minHeight: 0,
          ...(target ? { height: layout.compact ? 224 : 260 } : { flex: 1 }),
        }}
        contentContainerStyle={{ gap: 3, paddingBottom: 3 }}
      >
        {tab === "会话" && target ? (
          <Conversations
            {...props}
            target={target}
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
        ) : tab === "服务商" ? (
          catalog.isPending ? (
            <Note theme={theme} text="正在读取服务商…" />
          ) : catalog.isError ? (
            <Note theme={theme} text={catalog.error.message} retry={() => void catalog.refetch()} />
          ) : services.length ? (
            services.map((s) => (
              <Choice
                key={s.provider}
                theme={theme}
                hostId={host.id}
                provider={s.provider}
                title={s.label || s.provider}
                detail={s.description}
                selected={s.provider === selected}
                tail={s.provider === provider ? "当前" : undefined}
                disabled={busy}
                onPress={() => {
                  preview(s.provider);
                  go("模型");
                }}
              />
            ))
          ) : (
            <Note
              theme={theme}
              text={
                term
                  ? "没有匹配的服务商"
                  : discovering(entries)
                    ? "正在发现服务商…"
                    : "暂无就绪的服务商"
              }
              retry={() => void catalog.refetch()}
            />
          )
        ) : catalog.isError ? (
          <Note theme={theme} text="服务商读取失败" retry={() => void catalog.refetch()} />
        ) : selected ? (
          <Models
            {...props}
            key={selected + "/" + revision}
            provider={selected}
            current={selected === provider ? model : null}
            search={term}
            entry={entry}
            busy={
              busy ||
              catalog.isFetching ||
              !entry ||
              entry.status !== "ready" ||
              entry.enabled === false
            }
            choose={(m) => void perform(() => apply(m))}
          />
        ) : (
          <Note theme={theme} text="请先选择服务商" />
        )}
      </ScrollView>
    </View>
  );
}
