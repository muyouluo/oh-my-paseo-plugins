import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  getPaseoClient,
  useHosts,
  useWorkspace,
  useNewWorkspace,
  useProjects,
  type PluginNewWorkspaceItemProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { titleKey } from "../shared/naming";
import { row, flex, type Theme } from "./Changes";
import { ProjectScope, sourceName } from "./scope";
import { fieldOutline } from "./web";

function problem(error: unknown) {
  return error instanceof Error ? error.message : "未能保存名称，请重试";
}

export function WorkspaceName({
  visible,
  ...props
}: PluginNewWorkspaceItemProps & { visible: boolean }) {
  const setup = useNewWorkspace();
  const [project] = useProjects({
    hosts: [setup.host.id],
    where: (p) => p.ref.id === setup.project?.id,
  });
  return (
    <>
      {project ? <ProjectScope reference={project} /> : null}
      {visible ? <Field {...props} /> : null}
    </>
  );
}
function Field({ theme, layout }: PluginNewWorkspaceItemProps) {
  const setup = useNewWorkspace();
  const connection = useHosts().find((h) => h.serverId === setup.host.id);
  const online = !connection || connection.status === "online";
  const c = theme.colors;
  const raw = setup.metadata[titleKey];
  const value = typeof raw === "string" ? raw : "";
  const compact = layout.compact;
  const [nameWidth, resize] = useState(190);
  const [focused, focus] = useState(false);
  const toast = useToast();
  const update = (text: string) => {
    void setup.setMetadata({ [titleKey]: text || null }).catch((e) => toast.error(problem(e)));
  };
  return (
    <View
      onLayout={(e) => resize(e.nativeEvent.layout.width)}
      style={{
        width: compact ? "100%" : "28%",
        maxWidth: compact ? "100%" : 190,
        minWidth: compact ? 0 : 80,
        flexShrink: compact ? 0 : 1.5,
        paddingHorizontal: compact ? 11 : 7,
        minHeight: compact ? 56 : 32,
        justifyContent: "center",
        gap: 2,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: focused ? c.accent : "transparent",
        backgroundColor: compact ? c.surface1 : "transparent",
      }}
    >
      {compact ? (
        <Text style={{ fontSize: theme.fontSize?.sm ?? 12, color: c.foregroundMuted }}>
          工作区名称
        </Text>
      ) : null}
      <View style={[row, { gap: compact ? 6 : 4 }]}>
        <Icon size={16} name="PencilLine" color={c.foregroundMuted} />
        <TextInput
          testID="t3-new-name"
          onFocus={() => focus(true)}
          onBlur={() => focus(false)}
          editable={online}
          accessibilityLabel="工作区名称"
          style={[
            fieldOutline,
            flex,
            {
              padding: 0,
              minHeight: compact ? 22 : 30,
              color: c.foreground,
              fontSize: theme.fontSize?.base ?? 14,
            },
          ]}
          maxLength={128}
          placeholder={
            compact
              ? "自动生成"
              : nameWidth < (theme.fontSize?.base ?? 14) * 8 + 45
                ? "工作区名"
                : "工作区名称（可选）"
          }
          placeholderTextColor={c.foregroundMuted}
          returnKeyType="done"
          value={value}
          onChangeText={update}
        />
        {value && online ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="清空并恢复自动命名"
            hitSlop={10}
            onPress={() => update("")}
          >
            <Icon name="CircleX" size={16} color={c.foregroundMuted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function Rename({
  target,
  theme,
  finish,
  online,
}: {
  target: WorkspaceRef;
  theme: Theme;
  finish: () => void;
  online: boolean;
}) {
  const workspace = useWorkspace(target, (w) => ({
    name: w.name,
    title: w.title,
    project: w.projectDisplayName,
  }));
  const [initial] = useState(() => workspace?.title ?? null);
  const [text, set] = useState(() => workspace?.title ?? "");
  const host = sourceName(useHosts(), target.hostId);
  const [busy, working] = useState(false);
  const [focused, focus] = useState(false);
  const saving = useRef(false);
  const [error, fail] = useState("");
  const toast = useToast();
  const c = theme.colors;
  const sm = theme.fontSize?.sm ?? 12;
  const base = theme.fontSize?.base ?? 14;
  const changed = workspace && (workspace.title ?? null) !== initial;
  const title = text.trim() || null;
  const blocked = !online || !workspace || busy || !!changed || title === initial;
  async function apply() {
    if (blocked || saving.current) return;
    saving.current = true;
    working(true);
    fail("");
    try {
      const result = await getPaseoClient(target.hostId).workspaces.ref(target.id).setTitle(title);
      toast.show(result.title ? "已改名为 " + result.title : "已恢复自动名称");
      finish();
    } catch (e) {
      fail(problem(e));
    } finally {
      working(false);
      saving.current = false;
    }
  }
  const message = !workspace
    ? "工作区不可用"
    : !online
      ? "主机离线，重新连接后保存"
      : changed
        ? "名称已在别处修改，请重新打开"
        : error;
  return (
    <View
      style={{
        paddingHorizontal: 11,
        paddingTop: 9,
        backgroundColor: c.surface1,
        borderColor: c.border,
        borderWidth: 1,
        borderRadius: 12,
        gap: 7,
      }}
    >
      <View style={row}>
        <Icon name="PencilLine" size={15} color={c.accent} />
        <Text style={{ fontSize: base, color: c.foreground, fontWeight: "600" }}>工作区名称</Text>
        <Text
          numberOfLines={1}
          style={[flex, { fontSize: sm, textAlign: "right", color: c.foregroundMuted }]}
        >
          {[host, workspace?.project].filter(Boolean).join(" · ")}
        </Text>
      </View>
      <TextInput
        value={text}
        testID="t3-edit-name"
        accessibilityLabel="工作区名称"
        autoFocus
        onFocus={() => focus(true)}
        onBlur={() => focus(false)}
        selectTextOnFocus
        maxLength={128}
        editable={!busy}
        onChangeText={(v) => {
          set(v);
          fail("");
        }}
        returnKeyType="done"
        onSubmitEditing={() => void apply()}
        placeholder={initial ? "恢复自动名称" : workspace?.name || "自动名称"}
        placeholderTextColor={c.foregroundMuted}
        style={[
          fieldOutline,
          {
            fontSize: base,
            color: c.foreground,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: focused ? c.accent : "transparent",
            paddingHorizontal: 10,
            minHeight: 44,
            backgroundColor: c.surface0,
          },
        ]}
      />
      {message ? (
        <Text accessibilityRole="alert" style={{ fontSize: sm, color: c.statusDanger }}>
          {message}
        </Text>
      ) : null}
      <View style={[row, { gap: 4 }]}>
        <Text numberOfLines={2} style={[flex, { fontSize: sm, color: c.foregroundMuted }]}>
          {title ? "仅修改显示名称" : initial ? "留空恢复自动名称" : "当前使用自动名称"}
        </Text>
        <Pressable
          disabled={busy}
          accessibilityRole="button"
          onPress={finish}
          style={{ minHeight: 44, minWidth: 48, justifyContent: "center", alignItems: "center" }}
        >
          <Text style={{ color: c.foregroundMuted, fontSize: base }}>取消</Text>
        </Pressable>
        <Pressable
          testID="t3-save-name"
          accessibilityRole="button"
          disabled={blocked}
          onPress={() => void apply()}
          style={{ minHeight: 44, justifyContent: "center", opacity: blocked ? 0.55 : 1 }}
        >
          <View
            style={{
              borderRadius: 8,
              paddingHorizontal: 14,
              paddingVertical: 7,
              backgroundColor: c.accent,
            }}
          >
            <Text style={{ color: c.accentForeground, fontWeight: "600", fontSize: base }}>
              {busy ? "保存中" : "保存"}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}
