import { useState } from "react";
import { Pressable, Text, View, Platform } from "react-native";
import type { PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { citation, type Step, type EditLine } from "./history";

type Theme = PluginAgentPanelProps["theme"];
export const row = { flexDirection: "row", alignItems: "center", gap: 8 } as const;
export const flex = { flex: 1, minWidth: 0 };
const mono = Platform.OS === "ios" ? "Menlo" : "monospace";

export function Stats({ steps, theme }: { steps: Step[]; theme: Theme }) {
  const lines = steps.flatMap((s) => s.lines || []);
  const plus = lines.filter((l) => l.kind === "add").length;
  const minus = lines.filter((l) => l.kind === "remove").length;
  if (!plus && !minus) return null;
  const size = theme.fontSize?.sm ?? 12;
  return (
    <View style={row}>
      <Text style={{ fontSize: size, fontFamily: mono, color: theme.colors.statusSuccess }}>
        +{plus}
      </Text>
      <Text style={{ fontSize: size, fontFamily: mono, color: theme.colors.statusDanger }}>
        −{minus}
      </Text>
    </View>
  );
}

export function Trace({ steps, theme }: { steps: Step[]; theme: Theme }) {
  const c = theme.colors;
  return (
    <View style={[row, { gap: 3, height: 22 }]}>
      {steps.slice(-10).map((step) => (
        <View
          key={step.id}
          style={{
            height: step.lines ? 18 : ({ shell: 13, read: 6, search: 10 }[step.kind] ?? 7),
            width: 3,
            borderRadius: 2,
            backgroundColor:
              step.status === "failed"
                ? c.statusDanger
                : (step.lines && c.accent) || c.foregroundMuted,
            opacity: step.lines ? 1 : 0.55,
          }}
        />
      ))}
    </View>
  );
}

export function Change({
  step,
  theme,
  read,
  toggle,
  insert,
}: {
  step: Step;
  theme: Theme;
  read: boolean;
  toggle: () => void;
  insert: (text: string) => void;
}) {
  const [expanded, expand] = useState(!read);
  const c = theme.colors;
  const size = theme.fontSize?.sm ?? 12;
  const [limit, more] = useState(40);
  const lines = step.lines || [];
  const chevron = expanded ? "ChevronDown" : "ChevronRight";
  return (
    <View style={{ borderRadius: 12, borderWidth: 1, borderColor: c.border, overflow: "hidden" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => expand(!expanded)}
        style={[row, { padding: 12, backgroundColor: c.surface1 }]}
      >
        <Icon
          name={read ? "CircleCheck" : chevron}
          size={15}
          color={read ? c.statusSuccess : c.foregroundMuted}
        />
        <Text
          style={[
            flex,
            { fontSize: theme.fontSize?.base ?? 14, color: c.foreground, fontWeight: "600" },
          ]}
          numberOfLines={1}
        >
          {step.label.split(/[\\/]/).pop()}
        </Text>
        <Stats steps={[step]} theme={theme} />
      </Pressable>
      {expanded ? (
        <View>
          <Text
            numberOfLines={1}
            ellipsizeMode="middle"
            style={{ fontSize: size, color: c.foregroundMuted, padding: 9 }}
          >
            {step.label}
          </Text>
          {lines.slice(0, limit).map((line, i) => (
            <CodeRow
              key={i}
              line={line}
              theme={theme}
              onPress={() => insert(citation(step.label, line))}
            />
          ))}
          {lines.length > limit ? (
            <Pressable accessibilityRole="button" onPress={() => more(limit + 40)}>
              <Text style={{ padding: 10, fontSize: size, color: c.accent }}>继续展开</Text>
            </Pressable>
          ) : null}
          {step.clipped ? (
            <Text style={{ color: c.foregroundMuted, padding: 8, fontSize: size }}>
              片段过长，仅显示部分内容
            </Text>
          ) : null}
          <View
            style={[
              row,
              {
                paddingHorizontal: 10,
                justifyContent: "space-between",
                borderTopWidth: 1,
                borderColor: c.border,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => insert(citation(step.label))}
              style={[row, { height: 42 }]}
            >
              <Icon name="Plus" size={14} color={c.accent} />
              <Text style={{ fontSize: size, color: c.accent }}>引用文件</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                toggle();
                expand(read);
              }}
              style={[row, { height: 42 }]}
            >
              <Icon name="Check" size={14} color={c.foregroundMuted} />
              <Text style={{ fontSize: size, color: c.foregroundMuted }}>
                {read ? "撤销已阅" : "标为已阅"}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function CodeRow({ line, theme, onPress }: { line: EditLine; theme: Theme; onPress: () => void }) {
  const c = theme.colors;
  const add = line.kind === "add",
    remove = line.kind === "remove",
    header = line.kind === "header";
  const color = {
    add: c.statusSuccess,
    remove: c.statusDanger,
    same: c.foregroundMuted,
    header: c.foregroundMuted,
  }[line.kind];
  const sign = { add: "+", remove: "−", same: " ", header: "" }[line.kind];
  const surface = header ? c.surface1 : c.surface0;
  const size = theme.fontSize?.sm ?? 12;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={header}
      onPress={onPress}
      style={({ pressed }) => [
        row,
        {
          alignItems: "flex-start",
          paddingVertical: 6,
          paddingHorizontal: 8,
          backgroundColor: pressed ? c.surface2 : surface,
        },
      ]}
    >
      {add || remove ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            backgroundColor: color,
            opacity: 0.11,
          }}
        />
      ) : null}
      {!header ? (
        <Text style={{ color, fontFamily: mono, fontSize: size, minWidth: 34, textAlign: "right" }}>
          {line.line ?? ""} {sign}
        </Text>
      ) : null}
      <Text
        style={[
          flex,
          {
            color: header ? c.foregroundMuted : c.foreground,
            fontFamily: mono,
            fontSize: size,
            lineHeight: size + 5,
          },
        ]}
      >
        {header
          ? line.text
          : (line.text || " ")
              .split(
                /(\b(?:function|const|return|if|else|false|true|export|let|async|await|import|from)\b)/g,
              )
              .map((token, i) =>
                i % 2 ? (
                  <Text key={i} style={{ color: c.accent, fontWeight: "600" }}>
                    {token}
                  </Text>
                ) : (
                  token
                ),
              )}
      </Text>
    </Pressable>
  );
}
