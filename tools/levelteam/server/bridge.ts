import { execFile } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { answers, receipts, status, synced } from "../shared/contract";

const observed = z.object({
  ok: z.literal(true),
  status: z.enum(["held", "ignored", "duplicate", "queued", "submitted"]),
});
const responses = { status, sync: synced, ask: answers, observe: observed, receipts };
type Command = keyof typeof responses;
type Failure = { ok: false; error: "unbound" | "unavailable" };
type Response<C extends Command> = z.infer<(typeof responses)[C]> | Failure;
const failure: Failure = { ok: false, error: "unavailable" };
const unbound: Failure = { ok: false, error: "unbound" };
const home = process.env.LEVELTEAM_HOME ?? path.join(homedir(), ".levelteam");

function absolute(value: unknown): value is string {
  return typeof value === "string" && path.isAbsolute(value) && !value.includes("\0")
    && (process.platform !== "win32" || /^[a-z]:[\\/]/i.test(value));
}

function contains(root: string, file: string) {
  const relative = path.relative(root, file);
  return relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

export function workspaces(): string[] {
  try {
    if (!absolute(home)) return [];
    const file = path.join(home, "config.json");
    const info = statSync(file);
    if (!info.isFile() || info.size > 1024 * 1024) return [];
    const list: unknown = JSON.parse(readFileSync(file, "utf8")).workspaces;
    if (!Array.isArray(list)) return [];
    return list.filter(absolute).map((root) => path.resolve(root));
  } catch {
    return [];
  }
}

export function bound(cwd: string) {
  if (!absolute(cwd) || !workspaces().some((root) => path.relative(root, cwd) === "")) return false;
  try {
    return path.relative(realpathSync(cwd), cwd) === "" && statSync(cwd).isDirectory();
  } catch {
    return false;
  }
}

function verifiedCli(pluginDirectory?: string) {
  const file = process.env.LEVELTEAM_CLI ?? path.join(home, "app", "cli.mjs");
  if (!absolute(file)) throw new Error("CLI 路径无效");
  const cli = realpathSync(file);
  const allowed = [home, homedir(), pluginDirectory]
    .filter(absolute)
    .some((root) => contains(realpathSync(root), cli));
  if (!allowed || !statSync(cli).isFile() || workspaces().some((root) => contains(root, cli))) {
    throw new Error("CLI 路径不受信任");
  }
  return cli;
}

function runtime() {
  if (process.platform !== "win32" || path.basename(process.execPath).toLowerCase() === "node.exe") return process.execPath;
  const root = process.env.ProgramW6432 ?? process.env.ProgramFiles;
  if (!absolute(root)) return process.execPath;
  try {
    const file = path.join(root, "nodejs", "node.exe");
    const actual = realpathSync(file);
    if (path.relative(file, actual) === "" && statSync(actual).isFile()) return actual;
  } catch {
    return process.execPath;
  }
  return process.execPath;
}

function environment() {
  const env: NodeJS.ProcessEnv = { ELECTRON_RUN_AS_NODE: "1" };
  for (const name of [
    "HOME", "USERPROFILE", "PATH", "TEMP", "TMP", "TMPDIR", "LOCALAPPDATA", "APPDATA",
    "SystemRoot", "WINDIR", "SystemDrive", "COMSPEC", "PATHEXT", "LEVELTEAM_HOME", "LEVELTEAM_CLI",
  ]) {
    if (process.env[name]) env[name] = process.env[name];
  }
  return env;
}

export function createBridge(pluginDirectory?: string) {
  const lifetime = new AbortController();
  let syncing: Promise<Response<"sync">> | undefined;

  async function run<C extends Command>(
    cwd: string,
    command: C,
    input: object = {},
    signal?: AbortSignal,
  ): Promise<Response<C>> {
    if (!bound(cwd)) return unbound;
    if (lifetime.signal.aborted || signal?.aborted) return failure;
    try {
      const cli = verifiedCli(pluginDirectory);
      const args = [cli, "--workspace", cwd, command];
      const options = {
        cwd: path.dirname(cli),
        env: environment(),
        windowsHide: true,
        shell: false,
        signal: lifetime.signal,
        maxBuffer: 1024 * 1024,
        timeout: command === "status" || command === "ask" ? 6000 : command === "sync" ? 70000 : 25000,
        encoding: "utf8" as const,
      };
      const raw = await new Promise<string>((resolve, reject) => {
        const stop = () => { child.kill(); };
        const child = execFile(runtime(), args, options, (err, stdout) => {
          signal?.removeEventListener("abort", stop);
          if (err) reject(err);
          else resolve(stdout);
        });
        signal?.addEventListener("abort", stop, { once: true });
        child.stdin?.on("error", reject);
        child.stdin?.end(JSON.stringify(input));
      });
      const data: unknown = JSON.parse(raw);
      if (z.object({ ok: z.literal(false), error: z.literal("unbound") }).safeParse(data).success) {
        return unbound;
      }
      const parsed = responses[command].parse(data);
      return parsed as Response<C>;
    } catch {
      return failure;
    }
  }

  function sync(cwd: string) {
    if (!bound(cwd)) return Promise.resolve(unbound);
    syncing ??= run(cwd, "sync").finally(() => { syncing = undefined; });
    return syncing;
  }

  return { run, sync, close: () => lifetime.abort() };
}
