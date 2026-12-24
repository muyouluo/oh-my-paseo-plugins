import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const target = z
  .object({
    hostId: z.string().min(1),
    workspaceId: z.string().min(1),
    path: z.string().min(1),
    worktree: z.boolean(),
  })
  .strict();

const inventory = z
  .object({
    title: z.string().nullable(),
    sessions: z.array(
      z
        .object({
          id: z.string().uuid(),
          updatedAt: z.string().min(1),
          archivedAt: z.string().min(1).nullable(),
        })
        .strict(),
    ),
  })
  .strict();

export type CleanupPlan = z.infer<typeof inventory>;
export const inspectCleanup = defineRpc({
  name: "workspace.inspect",
  input: target,
  output: inventory,
});

// Each confirmed step removes at most one exact ID. A lost response cannot
// trigger an automatic retry or leave a server-side loop deleting more items.
export const advanceCleanup = defineRpc({
  name: "workspace.cleanup",
  input: z.object({ target, plan: inventory, completed: z.number().int().nonnegative() }).strict(),
  output: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("deleted"), deletedId: z.string().uuid() }),
    z.object({ kind: z.literal("archived"), workspaceId: z.string() }),
  ]),
});
