import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const preferences = defineSettings({
  id: "levelteam",
  scope: "host",
  version: 1,
  schema: z.object({
    sync: z.boolean().default(true),
    capture: z.boolean().default(true),
  }),
});

export const line = (min: number, max: number) =>
  z.string().trim().min(min).max(max).regex(/^[^\r\n\x00]+$/u);

export const query = z.strictObject({ query: line(1, 200) });
export const card = z.strictObject({
  title: line(2, 200),
  match: z.array(z.array(line(1, 32)).min(1).max(24)).min(2).max(4),
  scope: line(2, 200),
  ask: line(2, 200),
  steps: line(4, 600),
  limit: line(2, 200),
});

const count = z.number().int().nonnegative();
export const status = z.object({
  ok: z.literal(true),
  enabled: z.literal(true),
  auto: z.boolean(),
  count,
  pending: count,
  held: count,
  version: z.string(),
});
export const synced = z.object({
  ok: z.literal(true),
  count,
  version: z.string(),
  pending: count,
  offline: z.boolean(),
});
export const answers = z.object({ ok: z.literal(true), cards: z.array(card) });
export const receipts = z.object({
  ok: z.literal(true),
  results: z.array(z.object({
    id: z.number().int().positive(),
    status: z.enum(["pending", "approved", "returned", "rejected", "published"]),
  })).max(20),
});
const error = z.object({ ok: z.literal(false), error: z.enum(["unbound", "unavailable"]) });
const result = z.union([status, synced, answers, receipts, error]);
export type Result = z.infer<typeof result>;

export const panel = defineRpc({
  name: "levelteam.panel",
  input: z.discriminatedUnion("action", [
    z.strictObject({ workspaceId: line(1, 256), action: z.literal("status") }),
    z.strictObject({ workspaceId: line(1, 256), action: z.literal("sync") }),
    z.strictObject({ workspaceId: line(1, 256), action: z.literal("receipts") }),
    z.strictObject({ workspaceId: line(1, 256), action: z.literal("ask"), query: query.shape.query }),
  ]),
  output: result,
});
