import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

// Keep the five existing roles and symbol IDs readable by older clients.
export const mark = z.object({
  symbol: z.string().min(1).max(80),
  color: z.enum(["accent", "statusSuccess", "statusWarning", "statusDanger", "foreground"]),
  original: z.literal(true).optional(),
});
export type Mark = z.infer<typeof mark>;

export const projectIcons = defineSettings({
  id: "shared-project-icons",
  scope: "host",
  version: 1,
  schema: z.object({
    // null restores the default even on devices with pre-sync overrides.
    icons: z.record(z.string(), mark.nullable()).default({}),
  }),
});
