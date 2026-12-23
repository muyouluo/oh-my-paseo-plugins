import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  getPaseoClient,
  useWorkspace,
  useNewWorkspace,
  useProjects,
  type PluginNewWorkspaceItemProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { titleKey } from "../shared/naming";
import { row, flex, type Theme } from "./Changes";

function problem(error: unknown) {
  return error instanceof Error ? error.message : "未能保存名称，请重试";
}

import { ProjectScope } from "./scope";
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
  const c = theme.colors;
  const value = setup.metadata[titleKey];
  const toast = useToast();
  return (
    <View
      style={[
        row,
        {
          minWidth: layout.compact ? 160 : 190,
          width: layout.compact ? "100%" : 214,
          paddingHorizontal: 10,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.surface1,
        },
      ]}
    >
      <Icon size={15} name="PencilLine" color={c.foregroundMuted} />
      <View style={[flex, layout.compact && { paddingVertical: 8, gap: 2 }]}>
        {layout.compact ? (
          <Text style={{ fontSize: theme.fontSize?.sm ?? 12, color: c.foregroundMuted }}>
            工作区名称
          </Text>
        ) : null}
        <TextInput
          testID="t3-new-name"
          accessibilityLabel="工作区名称"
          style={[
            {
              padding: 0,
              minHeight: layout.compact ? 22 : layout.platform === "web" ? 34 : 44,
              color: c.foreground,
              fontSize: theme.fontSize?.base ?? 14,
            },
          ]}
          maxLength={128}
          placeholder={layout.compact ? "留空自动生成" : "工作区名称（可选）"}
          placeholderTextColor={c.foregroundMuted}
          returnKeyType="done"
          value={typeof value === "string" ? value : ""}
          onChangeText={(text) => {
            void setup
              .setMetadata({ [titleKey]: text || null })
              .catch((e) => toast.error(problem(e)));
          }}
        />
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
  const [text, set] = useState(() => workspace?.title || workspace?.name || "");
  const [busy, working] = useState(false);
  const saving = useRef(false);
  const [error, fail] = useState("");
  const toast = useToast();
  const c = theme.colors;
  const sm = theme.fontSize?.sm ?? 12;
  const base = theme.fontSize?.base ?? 14;
  const changed = workspace && workspace.title !== initial;
  const blocked = !online || !workspace || busy || !!changed;
  async function apply() {
    if (blocked || saving.current) return;
    const title = text.trim() || null;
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
          {workspace?.project}
        </Text>
      </View>
      <TextInput
        value={text}
        testID="t3-edit-name"
        accessibilityLabel="工作区名称"
        autoFocus
        selectTextOnFocus
        maxLength={128}
        editable={!busy}
        onChangeText={(v) => {
          set(v);
          fail("");
        }}
        returnKeyType="done"
        onSubmitEditing={() => void apply()}
        placeholder="使用自动名称"
        placeholderTextColor={c.foregroundMuted}
        style={{
          fontSize: base,
          color: c.foreground,
          borderRadius: 8,
          paddingHorizontal: 10,
          minHeight: 44,
          borderWidth: 1,
          borderColor: c.accent,
          backgroundColor: c.surface0,
        }}
      />
      {message ? (
        <Text accessibilityRole="alert" style={{ fontSize: sm, color: c.statusDanger }}>
          {message}
        </Text>
      ) : null}
      <View style={[row, { gap: 4 }]}>
        <Text numberOfLines={2} style={[flex, { fontSize: sm, color: c.foregroundMuted }]}>
          {text.trim() ? "仅修改显示名称" : "留空恢复自动名称"}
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
