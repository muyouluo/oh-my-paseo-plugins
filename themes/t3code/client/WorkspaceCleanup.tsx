import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useRpc, type PluginSidebarViewProps, type WorkspaceRef } from "@getpaseo/plugin/client";
import { Icon, Modal, useToast } from "@getpaseo/plugin/client/ui";
import { inspectCleanup, advanceCleanup, type CleanupPlan } from "../shared/cleanup";
import type { WorkspaceIdentity } from "../shared/workspaceGuard";
import { checkActiveIds } from "../shared/inventory";
import { checkAvailable, exclusive } from "./archive";
import { row, flex } from "./Changes";

export type CleanupTarget = {
  ref: WorkspaceRef;
  sessionIds: string[];
  identity: WorkspaceIdentity;
  host: string;
  name: string;
  count: number;
  visibleCount: number;
};

function reason(error: unknown) {
  return error instanceof Error && /[\u3400-\u9fff]/.test(error.message)
    ? error.message.replace(/^Request failed:\s*/, "").replace(/\s+requestType=\S+.*$/, "")
    : "无法确认主机返回的结果，请刷新列表核对。";
}

// Keep this dialog outside the virtualized row. Deleting the penultimate
// session collapses the row, and deleting the last one replaces it again.
export function WorkspaceCleanup({
  target,
  view,
  close,
  archived: onArchived,
}: {
  target: CleanupTarget;
  view: PluginSidebarViewProps;
  close: () => void;
  archived: (ref: WorkspaceRef) => void;
}) {
  const { identity, host, name, count, visibleCount } = target;
  const { colors: c, fontSize } = view.theme;
  const base = fontSize?.base ?? 14;
  const sm = fontSize?.sm ?? 12;
  const inspect = useRpc(inspectCleanup);
  const step = useRpc(advanceCleanup);
  const toast = useToast();
  const [plan, show] = useState<CleanupPlan | null>(null);
  const [error, fail] = useState("");
  const [busy, working] = useState(false);
  const [ready, allowConfirm] = useState(false);
  const [completed, progress] = useState(0);
  const started = useRef(false);
  const mounted = useRef(false);
  const preview = useRef(inspect);
  useEffect(() => {
    mounted.current = true;
    const timer = setTimeout(() => allowConfirm(true), 400);
    let stale = false;
    void preview
      .current(identity)
      .then((result) => {
        if (stale) return;
        checkActiveIds(target.sessionIds, result.sessions);
        show(result);
      })
      .catch((e) => {
        if (!stale) fail(reason(e));
      });
    return () => {
      stale = true;
      clearTimeout(timer);
      mounted.current = false;
    };
  }, [identity, target.sessionIds]);
  const total = plan?.sessions.length ?? 0;
  const archived = plan ? total - count : 0;
  function dismiss() {
    if (!busy) close();
  }
  async function run() {
    if (!plan || !ready || started.current || error) return;
    started.current = true;
    working(true);
    let done = 0;
    try {
      checkAvailable(identity.hostId, identity.workspaceId);
      await exclusive(identity.hostId, identity.workspaceId, async () => {
        for (; done < total; done++) {
          if (!mounted.current) return;
          const reply = await step({ target: identity, plan, completed: done });
          if (reply.kind !== "deleted" || reply.deletedId !== plan.sessions[done].id)
            throw new Error("删除结果不确定，请刷新列表核对。");
          progress(done + 1);
        }
        if (!mounted.current) return;
        const reply = await step({ target: identity, plan, completed: done });
        if (reply.kind !== "archived" || reply.workspaceId !== identity.workspaceId)
          throw new Error("工作区归档结果不确定，请刷新列表核对。");
        onArchived(target.ref);
        toast.show(
          host + " · " + (done ? "已永久删除 " + done + " 个会话，" : "") + "已归档工作区",
        );
        close();
      });
    } catch (e) {
      fail(
        (done < total
          ? "已确认删除 " + done + " / " + total + " 个会话，未提交归档。请刷新核对本次结果。"
          : done
            ? "已删除 " + done + " 个会话，未确认归档。请刷新核对，仍在时可单独归档或从侧栏移除。"
            : "未确认工作区归档成功。") +
          "\n" +
          reason(e),
      );
      working(false);
    }
  }
  return (
    <Modal
      open
      title="删除工作区"
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
    >
      <Modal.Content contentContainerStyle={{ padding: 16, gap: 12 }}>
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: base, fontWeight: "600", color: c.foreground }}>
            {host} · {plan?.title || name}
          </Text>
          <Text selectable style={{ fontSize: sm, color: c.foregroundMuted }}>
            {identity.path}
          </Text>
        </View>
        {error ? (
          <Text accessibilityRole="alert" style={{ color: c.statusDanger, fontSize: base }}>
            {error}
          </Text>
        ) : !plan ? (
          <Text style={{ color: c.foregroundMuted, fontSize: base }}>
            正在核对全部会话和归档记录…
          </Text>
        ) : (
          <>
            {total ? (
              <>
                <Text style={{ fontSize: base, color: c.foreground }}>
                  永久删除主机列出的 {total}{" "}
                  个会话及其历史，再归档工作区。所有设备同步，即使归档失败也无法恢复已删除的会话。
                </Text>
                <Text style={{ color: c.foregroundMuted, fontSize: base }}>
                  未归档 {count} 个
                  {count > visibleCount ? "（筛选隐藏 " + (count - visibleCount) + " 个）" : ""} ·
                  已归档 {archived} 个
                </Text>
              </>
            ) : (
              <Text style={{ fontSize: base, color: c.foreground }}>
                主机未列出会话，只会归档工作区。
              </Text>
            )}
            <Text style={{ color: c.statusWarning, fontSize: sm }}>
              {total ? "清理时请勿在其他设备继续会话。" : ""}归档会关闭此工作区的终端。
              {identity.worktree
                ? "最后一个引用移除后，Paseo 可能删除托管工作树。"
                : "普通项目目录保留，Paseo 托管目录在最后一个引用移除后可能被删除。"}
            </Text>
            <Pressable
              accessibilityRole="button"
              testID="t3-confirm-workspace-cleanup"
              accessibilityState={{ disabled: busy || !ready, busy }}
              disabled={busy || !ready}
              onPress={() => void run()}
              style={({ pressed }) => [
                row,
                {
                  minHeight: 46,
                  borderRadius: 8,
                  paddingHorizontal: 12,
                  opacity: ready ? 1 : 0.5,
                  backgroundColor: pressed ? c.surface2 : c.surface0,
                },
              ]}
            >
              {busy ? (
                <ActivityIndicator size="small" color={c.foregroundMuted} />
              ) : (
                <Icon
                  name={total ? "Trash2" : "Archive"}
                  size={16}
                  color={total ? c.statusDanger : c.foreground}
                />
              )}
              <Text
                style={[
                  flex,
                  {
                    color: total ? c.statusDanger : c.foreground,
                    fontSize: base,
                    fontWeight: "600",
                  },
                ]}
              >
                {busy
                  ? completed === total
                    ? "正在核对并归档工作区…"
                    : "正在删除第 " + (completed + 1) + " / " + total + " 个会话…"
                  : total
                    ? "确认永久删除 " + total + " 个会话"
                    : "确认归档工作区"}
              </Text>
            </Pressable>
          </>
        )}
        {!busy ? (
          <Pressable
            accessibilityRole="button"
            onPress={dismiss}
            style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ fontSize: base, color: c.foreground }}>{error ? "关闭" : "取消"}</Text>
          </Pressable>
        ) : null}
      </Modal.Content>
    </Modal>
  );
}
