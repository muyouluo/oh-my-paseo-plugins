import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const removeSession = defineRpc({
  name: "session.delete",
  input: z
    .object({
      hostId: z.string().min(1),
      workspaceId: z.string().min(1),
      path: z.string().min(1),
      agentId: z.string().uuid(),
      updatedAt: z.string().min(1),
    })
    .strict(),
  output: z.object({ deletedId: z.string().uuid() }),
});

export const prepareRemoval = defineRpc({
  name: "session.prepare",
  input: z
    .object({
      hostId: z.string().min(1),
      workspaceId: z.string().min(1),
      agentId: z.string().uuid(),
    })
    .strict(),
  output: z.object({ started: z.boolean() }),
});
