import { randomBytes } from "node:crypto";
import { readFileSync, renameSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { defaultAddress, type Input, type Result } from "../shared/relay";
import { Bridge } from "./bridge";

const address = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}:443$/);
const identity = z.string().regex(/^srv_[A-Za-z0-9_-]{12}$/);
const stateSchema = z.object({
  address,
  serverId: identity,
  key: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  port: z.number().int().min(1024).max(65535),
  previous: z.record(z.string(), z.unknown()).nullable(),
});
type State = z.infer<typeof stateSchema>;
const configSchema = z
  .object({
    daemon: z
      .object({
        auth: z.object({ password: z.string().optional() }).passthrough().optional(),
        relay: z.record(z.string(), z.unknown()).optional(),
      })
      .passthrough(),
  })
  .passthrough();

function atomic(path: string, value: unknown) {
  const tmp = `${path}.${randomBytes(8).toString("hex")}`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  try {
    renameSync(tmp, path);
  } catch (error) {
    unlinkSync(tmp);
    throw error;
  }
}
function selected(state: State, relay: Record<string, unknown> | undefined) {
  return relay?.endpoint === `127.0.0.1:${state.port}` && relay.publicEndpoint === state.address;
}
async function verify(state: State, code: string, activate: boolean) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8500);
  try {
    const response = await fetch(
      `https://${state.address}/omp-relay/v1/${activate ? "activate" : "check"}`,
      {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ serverId: state.serverId, key: state.key, code }),
      },
    );
    if (response.status === 403) return "邀请码已失效、已使用或此主机未获授权。";
    if (response.status === 429 || response.status === 503) return "请求太频繁，请稍后重试。";
    if (response.status === 200 && (await response.text()) === '{"ok":true}') return null;
  } catch {
    /* Keep socket errors and credentials out of the RPC response. */
  } finally {
    clearTimeout(timeout);
  }
  return "无法验证中继，请检查地址和网络。";
}

export function createSettings(home: string) {
  const bridge = new Bridge();
  const path = join(home, "config.json");
  const file = join(home, "private-relay.json");
  function load() {
    const raw = readFileSync(path, "utf8");
    const config = configSchema.parse(JSON.parse(raw.replace(/^\uFEFF/, "")));
    const serverId = identity.parse(readFileSync(join(home, "server-id"), "utf8").trim());
    const state = existsSync(file)
      ? stateSchema.parse(JSON.parse(readFileSync(file, "utf8")))
      : null;
    if (state && state.serverId !== serverId) throw new Error("Host changed");
    return { raw, config, serverId, state };
  }

  let bridgeFailure = false;
  const ready = (async () => {
    try {
      const { config, state } = load();
      if (state && selected(state, config.daemon.relay)) await bridge.start(state);
    } catch {
      bridgeFailure = true;
    }
  })();

  function display(ok: boolean, message: string): Result {
    const { config, state } = load();
    const current = config.daemon.relay;
    const privateRoute = state && selected(state, current);
    let mode: Result["mode"] = "off";
    if (current?.enabled) {
      mode = !current.endpoint || current.endpoint === "relay.paseo.sh:443" ? "official" : "other";
      if (privateRoute) mode = "private";
    }
    return {
      ok,
      message,
      mode,
      address: state?.address ?? defaultAddress,
      restorable: !!state,
      online: bridge.online,
    };
  }

  async function run(input: Input) {
    await ready;
    const { config, state, raw, serverId } = load();
    const current = config.daemon.relay;
    const save = (relay: Record<string, unknown> | null) => {
      // Preserve concurrent settings edits. The next daemon start picks up the endpoint.
      if (readFileSync(path, "utf8") !== raw) throw new Error("Config changed");
      if (relay) config.daemon.relay = relay;
      else delete config.daemon.relay;
      atomic(path, config);
    };
    if (input.action === "status") {
      if (bridgeFailure) return display(false, "中继端口不可用，请恢复原设置或检查端口占用。");
      return display(true, "");
    }
    if (
      state &&
      !selected(state, current) &&
      JSON.stringify(current ?? null) !== JSON.stringify(state.previous)
    )
      return display(false, "配置已发生变化，请先核对本机中继设置。");
    if (input.action === "restore" || input.action === "official") {
      if (!state && input.action === "restore") return display(false, "没有可恢复的设置。");
      if (!state && current?.endpoint && current.endpoint !== "relay.paseo.sh:443")
        return display(false, "此主机已有手动设置的中继，已保留原配置。");
      save(
        input.action === "official"
          ? { enabled: true, requireProtectedSecurity: true }
          : (state?.previous ?? null),
      );
      if (state) unlinkSync(file);
      bridge.close();
      bridgeFailure = false;
      return display(
        true,
        "已保存。请在电脑上等任务结束后重启后台，再配对手机。原邀请不会自动恢复。",
      );
    }

    return configure(input, { config, state, serverId, current }, save);
  }
  type Save = (relay: Record<string, unknown> | null) => void;
  type Context = Omit<ReturnType<typeof load>, "raw"> & {
    current: Record<string, unknown> | undefined;
  };
  async function configure(input: Input, context: Context, save: Save) {
    const { serverId, state, current } = context;
    const parsed = address.safeParse(input.address);
    if (!parsed.success)
      return display(false, "请填写中继域名和端口，例如 relay.example.com:443。");
    if (state && state.address !== parsed.data)
      return display(false, "请先恢复原设置，再更换中继。");
    const code = input.code?.trim() ?? "";
    if ((!state || code) && !/^omp_[A-Za-z0-9_-]{32}$/.test(code))
      return display(false, "请填写完整的一次性邀请码。");
    const binding = state ?? {
      serverId,
      address: parsed.data,
      key: randomBytes(32).toString("base64url"),
      port: 0,
      previous: current ?? null,
    };
    if (input.action === "check") {
      const problem = await verify(binding, code, false);
      return display(!problem, problem ?? "中继验证通过，测试不会消耗邀请码。");
    }

    return activate(context, binding, code, save);
  }
  async function activate(
    { config, state, current }: Context,
    binding: State,
    code: string,
    save: Save,
  ) {
    if (!config.daemon.auth?.password && !process.env.PASEO_PASSWORD?.trim())
      return display(false, "请先在「设置 → 设备 → 访问 → 密码」设置这台电脑的独立密码。");
    if (!state) {
      const problem = await verify(binding, code, false);
      if (problem) return display(false, problem);
      bridge.close();
      binding.port = await bridge.start(binding);
      atomic(file, binding);
    } else if (!selected(state, current) || bridgeFailure) {
      bridge.close();
      await bridge.start(binding);
    }
    // Persist the key before redeeming. A lost response is safe to retry.
    const problem = await verify(binding, code, true);
    if (problem) return display(false, problem);
    bridgeFailure = false;
    save({
      enabled: true,
      endpoint: `127.0.0.1:${binding.port}`,
      useTls: false,
      publicEndpoint: binding.address,
      publicUseTls: true,
      requireProtectedSecurity: true,
    });
    return display(true, "已绑定。任务结束后在电脑端重启后台，再用手机扫描这台电脑的新配对码。");
  }
  let busy = false;
  return {
    async handle(input: Input): Promise<Result> {
      if (busy) throw new Error("中继设置正在更新，请稍后重试。");
      busy = true;
      try {
        return await run(input);
      } catch {
        return {
          ok: false,
          message: "本机配置不可用或刚刚改动，请检查后重试。",
          mode: "other",
          address: defaultAddress,
          online: false,
          restorable: false,
        };
      } finally {
        busy = false;
      }
    },
    close: async () => {
      await ready;
      bridge.close();
    },
  };
}
