import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSettings } from "../plugin/server/settings";

const invite = { address: "relay.example.com:443", code: `omp_${"a".repeat(32)}` };
const config = { daemon: { relay: { enabled: false }, auth: { password: "fixture" } }, extra: 1 };
const response = () => new Response('{"ok":true}');
let home: string;
let path: string;
let settings: ReturnType<typeof createSettings>;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "omp-relay-"));
  path = join(home, "config.json");
  writeFileSync(path, JSON.stringify(config));
  writeFileSync(join(home, "server-id"), "srv_0123456789ab");
  vi.stubEnv("PASEO_PASSWORD", "");
  settings = createSettings(home);
});

afterEach(async () => {
  await settings.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true });
});

it("does not bind on check and restores the entire previous relay on request", async () => {
  const request = vi.fn(async () => response());
  vi.stubGlobal("fetch", request);
  const state = join(home, "private-relay.json");
  expect(await settings.handle({ action: "check", ...invite })).toMatchObject({ ok: true });
  expect(existsSync(state)).toBe(false);
  expect(await settings.handle({ action: "join", ...invite })).toMatchObject({ mode: "private" });
  const saved = JSON.parse(readFileSync(state, "utf8"));
  expect(readFileSync(state, "utf8")).not.toContain(invite.code);
  expect(readFileSync(path, "utf8")).not.toContain(saved.key);
  expect(JSON.parse(readFileSync(path, "utf8")).daemon.relay).toMatchObject({
    publicEndpoint: invite.address,
    requireProtectedSecurity: true,
    publicUseTls: true,
    endpoint: `127.0.0.1:${saved.port}`,
  });
  expect(await settings.handle({ action: "restore" })).toMatchObject({ ok: true, mode: "off" });
  expect(existsSync(state)).toBe(false);
  expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(config);
});

it("rejects missing passwords and invalid destinations before sending the invite", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  expect((await settings.handle({ action: "check", ...invite, address: "localhost:443" })).ok).toBe(
    false,
  );
  writeFileSync(path, JSON.stringify({ daemon: {} }));
  expect((await settings.handle({ action: "join", ...invite })).ok).toBe(false);
  expect(request).not.toHaveBeenCalled();
});

it("does not overwrite concurrent changes and keeps the binding for a safe retry", async () => {
  const changed = { ...config, extra: 2 };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      writeFileSync(path, JSON.stringify(changed));
      return response();
    }),
  );
  expect((await settings.handle({ action: "join", ...invite })).ok).toBe(false);
  expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(changed);
  const state = join(home, "private-relay.json");
  const before = readFileSync(state, "utf8");
  expect((await settings.handle({ action: "join", address: invite.address })).ok).toBe(true);
  expect(readFileSync(state, "utf8")).toBe(before);
  expect(JSON.parse(readFileSync(path, "utf8")).extra).toBe(2);
});
