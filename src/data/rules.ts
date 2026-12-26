import { z } from "zod";
import { MAX_MOVE_VIBRATION } from "./limits";

/*
 * Rules shared by every faction.
 * - lowPowerBuildSpeed: per-mille of normal build speed while a player uses more power than it makes
 * - queueLimit: most items a single production queue may hold
 * - moveVibration: vibration strength a moving ground unit on sand adds to its tile each tick
 */
const RulesSchema = z.strictObject({
  lowPowerBuildSpeed: z.number().int().min(1).max(1000),
  queueLimit: z.number().int().positive(),
  moveVibration: z.number().int().min(1).max(MAX_MOVE_VIBRATION),
});

export type Rules = z.infer<typeof RulesSchema>;
export type ProductionRules = Pick<Rules, "lowPowerBuildSpeed" | "queueLimit">;

export function loadRules(raw: unknown): Rules {
  const result = RulesSchema.safeParse(raw);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => issue.message).join("; ");
  throw new Error(`Invalid rules: ${details}`);
}
