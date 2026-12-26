import { z } from "zod";
import { parseOrThrow } from "./parseOrThrow";

/*
 * Production rules shared by every faction.
 * - lowPowerBuildSpeed: per-mille of normal build speed while a player uses more power than it makes
 * - queueLimit: most items a single production queue may hold
 */
const RulesSchema = z.strictObject({
  lowPowerBuildSpeed: z.number().int().min(1).max(1000),
  queueLimit: z.number().int().positive(),
});

export type ProductionRules = z.infer<typeof RulesSchema>;

export function loadRules(raw: unknown): ProductionRules {
  return parseOrThrow(RulesSchema, raw, "rules");
}
