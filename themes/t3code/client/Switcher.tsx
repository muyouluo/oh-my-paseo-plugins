import { useState, useRef } from "react";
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
  const cwd = useWorkspace(target.workspaceId, (w) => w.directory);
  if (!composer)
    return (
      <Text style={{ padding: 16, color: props.theme.colors.foregroundMuted }}>当前会话不可用</Text>
    );
  return <Chooser {...props} target={target} composer={composer} cwd={cwd ?? undefined} />;
}

export function DraftChoice(props: Host) {
  const composer = useComposer();
  const [open, setOpen] = useState(false);
  const [collapsed, collapse] = useState(false);
  if (composer.context === "agent") return null;
  if (props.layout.compact && !collapsed)
    return (
      <View style={{ borderTopWidth: 1, borderColor: props.theme.colors.border, marginTop: 6 }}>
        <Chooser {...props} composer={composer} close={() => collapse(true)} />
      </View>
    );
  const c = props.theme.colors;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        testID="t3-draft-picker"
        accessibilityLabel="选择服务商与模型"
        onPress={() => (props.layout.compact ? collapse(false) : setOpen(true))}
        style={({ pressed }) => [
          row,
          {
            minHeight: props.layout.platform === "web" && !props.layout.compact ? 32 : 44,
            paddingHorizontal: 10,
            borderRadius: 8,
            backgroundColor: pressed ? c.surface2 : "transparent",
          },
        ]}
      >
        <Icon name="Layers" color={c.accent} size={16} />
        <Text style={{ fontSize: props.theme.fontSize?.base ?? 14, color: c.foreground }}>
          服务商与模型
        </Text>
        <Icon name="ChevronDown" color={c.foregroundMuted} size={14} />
      </Pressable>
      {!props.layout.compact ? (
        <Modal open={open} onOpenChange={setOpen} title="选择服务商与模型">
          <Modal.Content contentContainerStyle={{ padding: 0, gap: 0 }} scrollable={false}>
            {open ? <Chooser {...props} composer={composer} close={() => setOpen(false)} /> : null}
          </Modal.Content>
        </Modal>
      ) : null}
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
    title: a.title,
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
      (matches(search, a.title, a.provider, a.model) ||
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
    staleTime: 60000,
    retry: 1,
    queryFn: async () => {
      const response = await api.providers.listModels(provider, cwd ? { cwd } : undefined);
      if (response.error) throw new Error(response.error);
      return response.models ?? [];
    },
  });
  const [expanded, expand] = useState(false);
  const data = result.data?.length ? result.data : (entry?.models ?? []);
  const selectable = data.filter((m) => m.isSelectable !== false);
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
  if (!data.length && result.isPending) return <Note text="正在读取模型…" theme={theme} />;
  if (!data.length && result.isError)
    return <Note text={result.error.message} theme={theme} retry={() => void result.refetch()} />;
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
    staleTime: 30000,
    queryFn: async () => {
      const options = cwd ? { cwd } : undefined;
      const snapshot = await api.providers.snapshot(options);
      if (
        snapshot.entries.some((p) => p.enabled !== false && p.status === "loading") &&
        !snapshot.entries.some((p) => p.enabled !== false && p.status === "ready")
      ) {
        return api.providers.waitForReady({ ...options, timeoutMs: 8000 });
      }
      return snapshot;
    },
  });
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
    if (selected !== provider) {
      if (target) throw new Error("已有会话不能切换服务商");
      await composer.setProvider(selected);
    }
    try {
      await composer.setModel(m.id);
    } catch (error) {
      if (!provider && selected) throw new Error("服务商已更换，但模型未能应用，请重新选择模型");
      if (provider && provider !== selected) {
        try {
          await composer.setProvider(provider);
          if (model) await composer.setModel(model);
        } catch {
          throw new Error("模型切换失败，请检查当前服务商和模型");
        }
      }
      throw error;
    }
    toast.show("已切换到 " + (m.label || m.id));
  }
  return (
    <View
      style={{
        padding: 12,
        gap: 10,
        flexShrink: 1,
        minHeight: 0,
        maxHeight: layout.compact ? 466 : 452,
        paddingHorizontal: !target && layout.compact ? 0 : 12,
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
                : "选择服务商，再选模型"}
        </Text>
        {tab === "模型" && entry?.models?.some((m) => m.isSelectable !== false) ? (
          <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
            {entry.models.filter((m) => m.isSelectable !== false).length} 个模型
          </Text>
        ) : null}
      </View>
      <ScrollView
        key={tab}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        style={{
          flexShrink: 1,
          minHeight: 0,
          height: !target && layout.compact ? 220 : layout.compact ? 266 : 260,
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
                selected={s.provider === provider}
                tail={s.models?.length ? s.models.length + " 个模型" : undefined}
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
              text={term ? "没有匹配的服务商" : "暂无就绪的服务商"}
              retry={() => void catalog.refetch()}
            />
          )
        ) : selected ? (
          <Models
            {...props}
            key={selected}
            provider={selected}
            current={selected === provider ? model : null}
            search={term}
            entry={entry}
            busy={busy}
            choose={(m) => void perform(() => apply(m))}
          />
        ) : (
          <Note theme={theme} text="请先选择服务商" />
        )}
      </ScrollView>
    </View>
  );
}
