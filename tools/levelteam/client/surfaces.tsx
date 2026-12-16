import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import {
  useRpc, useSettings, type PluginSurfaceProps, type PluginWorkspacePanelProps,
} from "@getpaseo/plugin/client";
import {
  SettingsAction, SettingsCard, SettingsInput, SettingsRow, SettingsSection, SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { panel, preferences, query, type Result } from "../shared/contract";

export function LevelTeamSettings({ theme }: PluginSurfaceProps) {
  const settings = useSettings(preferences);
  const style = { color: theme.colors.foreground, fontSize: theme.fontSize?.base ?? 14 };
  if (settings.status === "loading") return <Text style={style}>正在读取设置…</Text>;
  if (settings.status !== "ready") {
    return <SettingsAction label="设置读取失败" actionLabel="重试" onPress={settings.reload} />;
  }
  const update = (values: Partial<typeof settings.values>) =>
    settings.save({ ...settings.values, ...values }, settings.revision);
  return (
    <SettingsSection title="此主机已绑定的工作区">
      <SettingsCard>
        <SettingsSwitch
          label="定时同步"
          hint="启动时和每 15 分钟同步一次，并重试已获授权的待发送项。关闭后仍可手动同步。"
          value={settings.values.sync}
          onValueChange={(sync) => { void update({ sync }); }}
          disabled={settings.saving}
        />
        <SettingsSwitch
          label="提炼任务经验"
          hint="只接收模型在任务完成后填写的结构化候选。本机授权决定是否送审。关闭后立即停止采集，重新开启后请新建会话。"
          value={settings.values.capture}
          onValueChange={(capture) => { void update({ capture }); }}
          disabled={settings.saving}
        />
      </SettingsCard>
      {settings.saveError ? <Text style={style}>未能保存，请刷新后重试。</Text> : null}
      <Text style={style}>在工作区输入 /levelteam 查看绑定、送审状态并搜索已审核经验。</Text>
    </SettingsSection>
  );
}

const reviewStatus = {
  pending: "待审核", approved: "已通过", returned: "已退回", rejected: "未通过", published: "已发布",
};

function describe(result: Result) {
  if (!result.ok) return result.error === "unbound"
    ? "当前工作区未绑定。请在安装工具中绑定此工作区的根目录，再刷新。"
    : "操作未完成，请检查网络或本机配置后重试。";
  if ("results" in result) return result.results.length
    ? result.results.map(({ id, status }) => "编号 " + id + " · " + reviewStatus[status]).join("\n")
    : "此账号暂无送审记录。";
  if ("cards" in result) return result.cards.length ? "匹配 " + result.cards.length + " 条" : "未找到匹配经验，试试其他关键词。";
  if ("offline" in result) return (result.offline ? "离线，继续使用缓存" : "已同步")
    + " · " + result.count + " 条经验 · 待发送 " + result.pending + " 条";
  return "已绑定 · 已审核 " + result.count + " 条 · 版本 " + (result.version.slice(0, 10) || "暂无")
    + "\n" + (result.auto ? "已允许自动送审" : "自动送审关闭")
    + " · 待发送 " + result.pending + " 条 · 本地拦截 " + result.held + " 条";
}

export function LevelTeamPanel({ workspaceId, theme, layout }: PluginWorkspacePanelProps) {
  const call = useRpc(panel);
  const [keywords, setKeywords] = useState("");
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(true);
  const text = { color: theme.colors.foreground, fontSize: theme.fontSize?.base ?? 14 };
  const valid = query.safeParse({ query: keywords }).success;
  const active = result && (result.ok || result.error !== "unbound");
  const failed = { ok: false, error: "unavailable" } as const;
  useEffect(() => {
    let current = true;
    setBusy(true);
    setResult(undefined);
    call({ workspaceId, action: "status" })
      .catch(() => failed)
      .then((value) => {
        if (!current) return;
        setResult(value);
        setBusy(false);
      });
    return () => { current = false; };
  }, [call, workspaceId]);

  async function run(action: "ask" | "sync" | "status" | "receipts") {
    setBusy(true);
    try {
      setResult(await call(action === "ask"
        ? { workspaceId, action, query: keywords.trim() }
        : { workspaceId, action }));
    } catch {
      setResult(failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
      contentContainerStyle={{ gap: 12, padding: layout.compact ? 12 : 24 }}
      keyboardShouldPersistTaps="handled"
    >
      <SettingsSection title="团队经验">
        <SettingsCard>
          <SettingsInput
            label="关键词"
            placeholder="输入问题关键词"
            hint="仅查询本地已审核经验。请勿输入个人信息、密钥或日志。"
            onChangeText={setKeywords}
            disabled={!active || busy}
          />
          <SettingsAction label="查询经验" actionLabel="查询" onPress={() => run("ask")}
            disabled={busy || !active || !valid} />
          <SettingsAction label="更新经验并重试已授权的待发送项" actionLabel="同步" onPress={() => run("sync")}
            disabled={busy || !active} />
          <SettingsAction label="本机账号的送审状态" actionLabel="查看" onPress={() => run("receipts")}
            hint="联网查询最多 20 条，仅显示编号和审核状态。" disabled={busy || !active} />
          <SettingsAction label="工作区与送审状态" actionLabel="刷新" disabled={busy}
            onPress={() => run("status")} />
        </SettingsCard>
      </SettingsSection>
      <Text style={text} selectable>{busy || !result ? "正在处理…" : describe(result)}</Text>
      {!busy && result?.ok && "cards" in result ? result.cards.map((card, index) => (
        <View key={index} style={{ gap: 8 }}>
          <SettingsSection title={card.title}>
            <SettingsCard>
              <SettingsRow label="适用范围" hint={card.scope} />
              <SettingsRow label="需要确认" hint={card.ask} />
              <SettingsRow label="操作步骤" hint={card.steps} />
              <SettingsRow label="适用边界" hint={card.limit} />
            </SettingsCard>
          </SettingsSection>
        </View>
      )) : null}
    </ScrollView>
  );
}
