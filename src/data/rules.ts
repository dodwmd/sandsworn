import { z } from "zod";
import {
  MAX_ALERT_TICKS,
  MAX_COST,
  MAX_MOVE_VIBRATION,
  MAX_REPLACEMENT_INTERVAL_TICKS,
} from "./limits";
import { parseOrThrow } from "./parseOrThrow";

/*
 * Rules shared by every faction.
 * - lowPowerBuildSpeed: per-mille of normal build speed while a player uses more power than it makes
 * - queueLimit: most items a single production queue may hold
 * - moveVibration: vibration strength a moving ground unit on sand adds to its tile each tick
 * - slabCost: glint a player pays for each concrete slab tile placed in play
 * - sellRefundPercent: share of a structure's cost credited when it is sold
 * - replacementHarvester: every intervalTicks a lifter flies the harvester unit to a seat that owns a
 *   refinery, has none alive or queued and cannot buy one
 * - wyrmAlert: ticks the wyrm sign banner and the minimap ping stay visible after the latest event
 */
const WyrmAlertSchema = z.strictObject({
  bannerTicks: z.number().int().min(1).max(MAX_ALERT_TICKS),
  minimapPingTicks: z.number().int().min(1).max(MAX_ALERT_TICKS),
});

const ReplacementHarvesterSchema = z.strictObject({
  intervalTicks: z.number().int().min(1).max(MAX_REPLACEMENT_INTERVAL_TICKS),
  harvester: z.string().min(1),
  lifter: z.string().min(1),
});

const RulesSchema = z.strictObject({
  lowPowerBuildSpeed: z.number().int().min(1).max(1000),
  queueLimit: z.number().int().positive(),
  moveVibration: z.number().int().min(1).max(MAX_MOVE_VIBRATION),
  slabCost: z.number().int().positive().max(MAX_COST),
  sellRefundPercent: z.number().int().min(0).max(100),
  replacementHarvester: ReplacementHarvesterSchema,
  wyrmAlert: WyrmAlertSchema,
});

export type Rules = z.infer<typeof RulesSchema>;
export type ReplacementHarvesterRules = Rules["replacementHarvester"];
export type ProductionRules = Pick<
  Rules,
  "lowPowerBuildSpeed" | "queueLimit" | "slabCost" | "sellRefundPercent"
>;

export function loadRules(raw: unknown): Rules {
  return parseOrThrow(RulesSchema, raw, "rules");
}
