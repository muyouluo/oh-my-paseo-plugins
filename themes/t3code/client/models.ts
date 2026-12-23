import type { PluginComposer } from "@getpaseo/plugin/client";

export function discovering(entries: readonly { enabled?: boolean; status: string }[]) {
  return entries.some((p) => p.enabled !== false && p.status === "loading");
}

export async function applyModel(composer: PluginComposer, provider: string, id: string) {
  const old = composer.agent;
  if (provider === old.provider) {
    await composer.setModel(id);
    return;
  }
  if (composer.context === "agent") throw new Error("已有会话不能切换服务商");
  await composer.setProvider(provider);
  try {
    await composer.setModel(id);
  } catch (error) {
    if (!old.provider) throw new Error("服务商已更换，但没有可恢复的原服务商，请重新选择");
    try {
      await composer.setProvider(old.provider);
    } catch {
      throw new Error("模型切换失败且原服务商不可用，请核对当前配置");
    }
    // Commands are sequential: restoring the model can reset its dependent fields.
    let incomplete = false;
    const restore = async (action: () => Promise<void>) => {
      try {
        await action();
      } catch {
        incomplete = true;
      }
    };
    const { model, mode, thinking, options } = old;
    if (model) await restore(() => composer.setModel(model));
    if (mode) await restore(() => composer.setMode(mode));
    if (thinking) await restore(() => composer.setThinking(thinking));
    if (Object.keys(options).length) await restore(() => composer.setOptions({ ...options }));
    if (incomplete) throw new Error("模型切换失败，部分参数未恢复，请检查模型、模式及推理设置");
    throw error;
  }
}

export function availableModels<T extends { isSelectable?: boolean | null }>(response: {
  error?: string | null;
  models?: readonly T[] | null;
}) {
  if (response.error) throw new Error(response.error);
  return response.models?.filter((m) => m.isSelectable !== false) ?? [];
}
