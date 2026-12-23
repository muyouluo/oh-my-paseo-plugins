import type { PluginComposer } from "@getpaseo/plugin/client";

export function discovering(entries: readonly { enabled?: boolean; status: string }[]) {
  return entries.some((p) => p.enabled !== false && p.status === "loading");
}

export function matches(search: string, ...parts: (string | null | undefined)[]) {
  return !search || parts.some((text) => text?.toLowerCase().includes(search));
}

export function appendTemplate(prompt: string, text: string) {
  return prompt + (prompt && !prompt.endsWith("\n") ? "\n" : "") + text;
}

type Model = {
  id: string;
  label: string;
  aliases?: readonly string[];
  description?: string;
  legacy?: boolean;
};
export function currentModel<T extends Model>(models: readonly T[], id?: string | null) {
  if (!id) return;
  // An exact ID wins if a legacy alias collides with another model.
  return models.find((m) => m.id === id) ?? models.find((m) => m.aliases?.includes(id));
}

// Prioritize the names people see. A mention in an unrelated model's
// description must not occupy the only visible result above the keyboard.
function searchRank(model: Model, term: string) {
  const names = [model.label.toLowerCase(), model.id.toLowerCase()];
  if (names.includes(term)) return 0;
  if (names.some((name) => name.startsWith(term))) return 1;
  if (names.some((name) => name.includes(term))) return 2;
  if (matches(term, ...(model.aliases ?? []))) return 3;
  return matches(term, model.description) ? 4 : -1;
}

export function modelRows<T extends Model>(
  models: readonly T[],
  pinned: readonly string[] | undefined,
  id: string | null,
  search: string,
  expanded: boolean,
) {
  const current = currentModel(models, id);
  const ranks = new Map([...new Set(pinned)].map((key, i) => [key, i]));
  const curated = models.some((m) => ranks.has(m.id));
  // The current model should be visible when reopening a short sheet.
  // Respect an explicit list from the user and keep search results stable.
  const rank = (m: T) => {
    if (curated) return ranks.get(m.id) ?? ranks.size;
    if (!search && m === current) return -1;
    return Number(!!m.legacy);
  };
  const ordered = [...models].sort((a, b) => rank(a) - rank(b));
  const primary = ordered.filter((m) => m === current || (curated ? ranks.has(m.id) : !m.legacy));
  const more = !search && primary.length ? ordered.length - primary.length : 0;
  const rows = search
    ? ordered
        .map((model) => ({ model, score: searchRank(model, search) }))
        .filter(({ score }) => score >= 0)
        .sort((a, b) => a.score - b.score)
        .map(({ model }) => model)
    : more && !expanded
      ? primary
      : ordered;
  return { rows, more, current };
}

export async function applyModel(
  composer: PluginComposer,
  provider: string,
  id: string,
  isCurrent: () => boolean = () => true,
) {
  function checkTarget() {
    if (!isCurrent()) throw new Error("草稿已切换，请核对所选模型");
  }
  checkTarget();
  const old = composer.agent;
  if (provider === old.provider) {
    await composer.setModel(id);
    return;
  }
  if (composer.context === "agent") throw new Error("已有会话不能切换服务商");
  await composer.setProvider(provider);
  checkTarget();
  try {
    await composer.setModel(id);
  } catch (error) {
    checkTarget();
    if (!old.provider) throw new Error("服务商已更换，但没有可恢复的原服务商，请重新选择");
    try {
      await composer.setProvider(old.provider);
    } catch {
      throw new Error("模型切换失败且原服务商不可用，请核对当前配置");
    }
    // Commands are sequential: restoring the model can reset its dependent fields.
    let incomplete = false;
    const restore = async (action: () => Promise<void>) => {
      checkTarget();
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
