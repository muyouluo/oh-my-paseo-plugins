import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

// Store theme roles so the same choice follows each device's theme.
export const mark = z.object({
  symbol: z.string().min(1).max(80),
  color: z.enum(["accent", "statusSuccess", "statusWarning", "statusDanger", "foreground"]),
});
export type Mark = z.infer<typeof mark>;

export const projectIcons = defineSettings({
  id: "shared-project-icons",
  scope: "host",
  version: 1,
  schema: z.object({
    // null explicitly restores Paseo's icon even on devices with pre-sync overrides.
    icons: z.record(z.string(), mark.nullable()).default({}),
  }),
});
