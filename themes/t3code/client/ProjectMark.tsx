import { createContext, useContext, useMemo, type ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { defineSettings } from "@getpaseo/plugin";
import { useSettings, type PluginSidebarViewProps, type ProjectRef } from "@getpaseo/plugin/client";
import { Icon, Modal, ProjectIcon, useToast } from "@getpaseo/plugin/client/ui";
import { z } from "zod";
import { mark, projectIcons, type Mark } from "../shared/projectIcons";
import { SymbolPicker } from "./SymbolPicker";
import { knownSymbol, suggestedSymbol } from "./symbols";
import { darkSurface, projectArtwork } from "./artwork";

// This document predates sync. Never upload the whole device's overrides.
const marks = defineSettings({
  id: "project-icons",
  scope: "device",
  version: 1,
  schema: z.object({
    icons: z.record(z.string(), mark).default({}),
    defaults: z.array(z.string()).default([]),
  }),
});

function useIconSettings() {
  const local = useSettings(marks);
  const shared = useSettings(projectIcons);
  return { local, shared };
}
const Settings = createContext<ReturnType<typeof useIconSettings> | null>(null);

// One subscription for the sidebar, regardless of how many projects are visible.
export function ProjectIcons({ children }: { children: ReactNode }) {
  const values = useIconSettings();
  return <Settings.Provider value={values}>{children}</Settings.Provider>;
}

type Props = {
  view: PluginSidebarViewProps;
  project: ProjectRef;
  iconRevision?: string | null;
  label: string;
  host: string;
  iconKey: string;
  sharedIconKey: string;
  legacyIconKey?: string;
  source: boolean;
  editing: boolean;
  setEditing: (value: boolean) => void;
};

const center = { alignItems: "center", justifyContent: "center" } as const;

// A merged header and its source menus share a presentation key.
export function ProjectMark({
  view,
  project,
  iconRevision,
  label,
  host,
  iconKey,
  sharedIconKey,
  legacyIconKey,
  editing,
  setEditing,
  source,
}: Props) {
  const { local, shared } = useContext(Settings)!;
  const toast = useToast();
  const saved = local.status === "ready" ? local.values : undefined;
  const inherited = legacyIconKey && saved?.icons[legacyIconKey];
  const previous =
    saved?.icons[iconKey] ??
    (inherited && !saved?.defaults.includes(iconKey) ? inherited : undefined);
  const synced = shared.status === "ready" ? shared.values.icons[sharedIconKey] : undefined;
  const current = synced === undefined ? previous : synced;
  const initial =
    current && knownSymbol(current.symbol)
      ? { symbol: current.symbol, tint: current.original ? ("original" as const) : current.color }
      : undefined;
  const fallback = useMemo(() => suggestedSymbol(label, iconRevision), [label, iconRevision]);
  const symbol = initial?.symbol ?? fallback;
  const touch = view.layout.compact || view.layout.platform !== "web";
  const iconSize = touch ? 18 : 16;
  function close() {
    setEditing(false);
  }

  async function save(value: Mark | null) {
    if (shared.status !== "ready" || shared.saving) return;
    const icons = { ...shared.values.icons, [sharedIconKey]: value };
    if (await shared.save({ icons }, shared.revision)) close();
    else {
      toast.error("图标未同步，请检查主机连接后重试");
      void shared.reload();
    }
  }
  return (
    <>
      {source ? null : (
        <Pressable
          testID="t3-project-icon"
          accessibilityRole="button"
          accessibilityLabel={"更换项目图标 · " + label + (host ? " · " + host : "")}
          onPress={() => setEditing(true)}
          style={({ pressed }) => [
            center,
            { height: "100%", width: touch ? 44 : 34, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          {symbol ? (
            <Icon
              icon={projectArtwork(
                symbol,
                initial?.tint ?? "original",
                darkSurface(view.theme.colors.surface0),
              )}
              size={iconSize}
            />
          ) : (
            <ProjectIcon project={project} displayName={label} size={iconSize} />
          )}
        </Pressable>
      )}

      {editing &&
      shared.status === "ready" &&
      (synced !== undefined || local.status !== "loading") ? (
        <SymbolPicker
          key={sharedIconKey}
          view={view}
          label={host ? label + " · " + host : label}
          initial={initial}
          fallback={fallback}
          project={project}
          canReset={!!current}
          busy={shared.saving}
          save={(value) => void save(value)}
          close={close}
        />
      ) : editing ? (
        <Modal
          open
          title="项目图标"
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <Modal.Content>
            {shared.status === "loading" || shared.status === "ready" ? (
              <Text style={{ color: view.theme.colors.foregroundMuted }}>正在读取图标…</Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                style={{ minHeight: 44 }}
                onPress={() => void shared.reload()}
              >
                <Text style={{ color: view.theme.colors.accent }}>无法读取图标，点此重试</Text>
              </Pressable>
            )}
          </Modal.Content>
        </Modal>
      ) : null}
    </>
  );
}
