import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { defaultAddress, type Input, type Result } from "../shared/relay";

interface Props extends PluginSurfaceProps {
  call: (input: Input) => Promise<Result>;
  ui: Pick<
    typeof import("@getpaseo/plugin/client/ui"),
    | "SettingsAction"
    | "SettingsCard"
    | "SettingsInput"
    | "SettingsRow"
    | "SettingsSection"
    | "SettingsSelect"
  >;
}

const modes = {
  off: "未开启",
  official: "Paseo 官方中继",
  other: "自定义中继",
  private: "邀请中继",
};
const options = [
  { label: "邀请中继", value: "private" },
  { label: "Paseo 官方中继", value: "official" },
] as const;
function connectionHint(data: Result | undefined) {
  if (data?.mode !== "private") return "手机只扫描自己电脑上的配对码。";
  return (data.online ? "已连接 · " : "等待连接 · ") + data.address;
}
function settingsStyles(theme: PluginSurfaceProps["theme"], compact: boolean) {
  return {
    container: { gap: compact ? 12 : 18 },
    message: { color: theme.colors.foreground, fontSize: theme.fontSize?.base ?? 14 },
    note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize?.sm ?? 13 },
  };
}
function statusText(styles: ReturnType<typeof settingsStyles>, hint: string | undefined) {
  return (
    <>
      {hint ? (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {hint}
        </Text>
      ) : null}
      <Text style={styles.note}>
        消息端到端加密。管理员可以看到连接信息和流量。请勿发送配对码、密码或凭据。
      </Text>
    </>
  );
}
export function RelaySettings({ theme, layout, host, call, ui }: Props) {
  const {
    SettingsAction,
    SettingsCard,
    SettingsInput,
    SettingsRow,
    SettingsSection,
    SettingsSelect,
  } = ui;
  const styles = useMemo(() => settingsStyles(theme, layout.compact), [theme, layout.compact]);
  const cache = useQueryClient();
  const key = ["private-relay", host.id] as const;
  const status = useQuery({
    queryKey: key,
    queryFn: () => call({ action: "status" }),
    retry: false,
  });
  const [address, setAddress] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [choice, setChoice] = useState<"private" | "official">("private");
  const [reset, setReset] = useState(0);
  const change = useMutation({
    mutationFn: (input: Input) => call(input),
    gcTime: 0,
    retry: false,
    onSuccess: (data, input) => {
      cache.setQueryData(key, data);
      if (data.ok && input.action !== "check") {
        setCode("");
        setAddress(null);
        setReset((n) => n + 1);
      }
    },
  });
  const data = status.data;
  const endpoint = address ?? data?.address ?? defaultAddress;
  const disabled = change.isPending || !data;
  const hint = status.isError || change.isError ? "无法连接这台电脑，请稍后再试。" : data?.message;
  const invite = choice === "private";
  const { mutate } = change;
  const select = useCallback(
    (value: string) => setChoice(value === "official" ? "official" : "private"),
    [],
  );
  const test = useCallback(
    () => mutate({ action: "check", address: endpoint, code }),
    [mutate, endpoint, code],
  );
  const save = useCallback(
    () => mutate(invite ? { action: "join", address: endpoint, code } : { action: "official" }),
    [mutate, invite, endpoint, code],
  );
  const restore = useCallback(() => mutate({ action: "restore" }), [mutate]);
  return (
    <View style={styles.container}>
      <SettingsSection title="当前电脑">
        <SettingsCard>
          <SettingsRow
            label={data ? modes[data.mode] : "读取设置中…"}
            hint={connectionHint(data)}
          />
          <SettingsSelect
            label="使用中继"
            value={choice}
            options={options}
            disabled={disabled}
            onValueChange={select}
          />
        </SettingsCard>
      </SettingsSection>
      {invite && data ? (
        <SettingsSection title="邀请接入">
          <SettingsCard>
            <SettingsInput
              key={`address${reset}`}
              label="中继地址"
              placeholder="relay.example.com:443"
              initialValue={endpoint}
              onChangeText={setAddress}
              disabled={disabled || data.restorable}
            />
            <SettingsInput
              key={`invite${reset}`}
              label="一次性邀请码"
              secureTextEntry
              onChangeText={setCode}
              placeholder={data.restorable ? "已保存凭据可留空" : "omp_…"}
              disabled={disabled}
            />
            <SettingsAction
              label="测试连接"
              hint="不消耗邀请码。"
              actionLabel="测试"
              disabled={disabled}
              onPress={test}
            />
          </SettingsCard>
        </SettingsSection>
      ) : null}
      <SettingsCard>
        <SettingsAction
          label={invite ? "绑定这台电脑" : "使用官方中继"}
          hint={
            invite
              ? "先在「设置 → 设备」设置密码。保存后，等任务结束再重启后台。"
              : "切换后需要重新配对。返回邀请中继需要新授权。"
          }
          actionLabel={change.isPending ? "处理中…" : "保存"}
          disabled={disabled}
          onPress={save}
        />
        {data?.restorable ? (
          <SettingsAction
            label="恢复原中继"
            hint="清除本机邀请凭据。请在卸载插件前恢复，并联系管理员撤销授权。"
            actionLabel="恢复"
            disabled={disabled}
            onPress={restore}
          />
        ) : null}
      </SettingsCard>
      {statusText(styles, hint)}
    </View>
  );
}
