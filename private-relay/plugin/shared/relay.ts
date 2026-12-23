import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const defaultAddress = "";
export const request = z.object({
  action: z.enum(["status", "check", "join", "restore", "official"]),
  address: z.string().max(255).optional(),
  code: z.string().max(64).optional(),
});
export const result = z.object({
  ok: z.boolean(),
  message: z.string(),
  mode: z.enum(["private", "official", "other", "off"]),
  address: z.string(),
  restorable: z.boolean(),
  online: z.boolean(),
});
export type Input = z.infer<typeof request>;
export type Result = z.infer<typeof result>;
export const relay = defineRpc({ name: "relay.configure", input: request, output: result });
