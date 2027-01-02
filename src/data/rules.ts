import { z } from "zod";
import {
  MAX_ALERT_TICKS,
  MAX_IDLE_RESPONSE_RANGE,
  MAX_IDLE_SCAN_TICKS,
  MAX_COST,
  MAX_DISTURBANCE_CELL_SIZE,
  MAX_DISTURBANCE_RANGE,
  MAX_DISTURBANCE_TICKS,
  MAX_MOVE_VIBRATION,
  MAX_REPAIR_HP_PER_SECOND,
  MAX_ORDER_QUEUE,
  MAX_REPLACEMENT_INTERVAL_TICKS,
  MIN_DISTURBANCE_CELL_SIZE,
  MIN_DISTURBANCE_RANGE,
  MIN_IDLE_RESPONSE_RANGE,
} from "./limits";
import { parseOrThrow } from "./parseOrThrow";

/*
 * Rules shared by every faction.
 * - lowPowerBuildSpeed: per-mille of normal build speed while a player uses more power than it makes
 * - queueLimit: most items a single production queue may hold
 * - orderQueueLimit: most shift-queued legs a unit holds behind its current order
 * - moveVibration: vibration strength a moving ground unit on sand adds to its tile each tick
 * - disturbanceTicks: ticks a cell a moving wyrm stamped stays marked (hunting and roaming alike, so the mark does not tell the mode)
 * - disturbanceRange: thousandths of a tile; a unit or structure this close to a marked cell detects it
 * - disturbanceCellSize: side in tiles of a coarse disturbance cell; a mark covers the whole cell
 * - slabCost: glint a player pays for each concrete slab tile placed in play
 * - sellRefundPercent: share of a structure's cost credited when it is sold
 * - repairCostPercent: share of a structure's cost that repairing it from zero hp to full spends, charged pro rata to hp restored
 * - repairHpPerSecond: hp a repairing structure regains each second
 * - replacementHarvester: every intervalTicks a lifter flies the harvester unit to a seat that owns a
 *   refinery, has none alive or queued and cannot buy one
 * - assetAlert: cooldownTicks before the same struck asset raises another assetAttacked event, minimapPingTicks the ping lifetime on the minimap (orchestrator decision, owner to confirm)
 * - idleResponse: an idle armed ground unit of a human seat (not on hold; AI seats command their own units) that sees a hostile unit it can hit within range thousandths of a tile attack-moves to it; idle units are scanned every scanTicks (orchestrator decision, owner to confirm)
 * - wyrmAlert: ticks the wyrm sign banner and the minimap ping stay visible after the latest event
 */
const WyrmAlertSchema = z.strictObject({
  bannerTicks: z.number().int().min(1).max(MAX_ALERT_TICKS),
  minimapPingTicks: z.number().int().min(1).max(MAX_ALERT_TICKS),
});

const AssetAlertSchema = z.strictObject({
  cooldownTicks: z.number().int().min(1).max(MAX_ALERT_TICKS),
  minimapPingTicks: z.number().int().min(1).max(MAX_ALERT_TICKS),
});

const IdleResponseSchema = z.strictObject({
  range: z.number().int().min(MIN_IDLE_RESPONSE_RANGE).max(MAX_IDLE_RESPONSE_RANGE),
  scanTicks: z.number().int().min(1).max(MAX_IDLE_SCAN_TICKS),
});

const ReplacementHarvesterSchema = z.strictObject({
  intervalTicks: z.number().int().min(1).max(MAX_REPLACEMENT_INTERVAL_TICKS),
  harvester: z.string().min(1),
  lifter: z.string().min(1),
});

const RulesSchema = z.strictObject({
  lowPowerBuildSpeed: z.number().int().min(1).max(1000),
  queueLimit: z.number().int().positive(),
  orderQueueLimit: z.number().int().positive().max(MAX_ORDER_QUEUE),
  moveVibration: z.number().int().min(1).max(MAX_MOVE_VIBRATION),
  disturbanceTicks: z.number().int().min(1).max(MAX_DISTURBANCE_TICKS),
  disturbanceCellSize: z
    .number()
    .int()
    .min(MIN_DISTURBANCE_CELL_SIZE)
    .max(MAX_DISTURBANCE_CELL_SIZE),
  disturbanceRange: z.number().int().min(MIN_DISTURBANCE_RANGE).max(MAX_DISTURBANCE_RANGE),
  slabCost: z.number().int().positive().max(MAX_COST),
  sellRefundPercent: z.number().int().min(0).max(100),
  repairCostPercent: z.number().int().min(1).max(100),
  repairHpPerSecond: z.number().int().min(1).max(MAX_REPAIR_HP_PER_SECOND),
  replacementHarvester: ReplacementHarvesterSchema,
  wyrmAlert: WyrmAlertSchema,
  assetAlert: AssetAlertSchema,
  idleResponse: IdleResponseSchema,
});

export type Rules = z.infer<typeof RulesSchema>;
export type IdleResponseRules = Rules["idleResponse"];
export type ReplacementHarvesterRules = Rules["replacementHarvester"];
export type ProductionRules = Pick<
  Rules,
  | "lowPowerBuildSpeed"
  | "queueLimit"
  | "slabCost"
  | "sellRefundPercent"
  | "repairCostPercent"
  | "repairHpPerSecond"
>;

export function loadRules(raw: unknown): Rules {
  return parseOrThrow(RulesSchema, raw, "rules");
}
