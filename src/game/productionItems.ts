import type { FactionDef, StructureDef, UnitDef } from "../data/schema";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { DefLookup } from "../sim/defs";
import { modifierOf, scaled } from "../sim/production-math";
import type { ProductionItemView } from "../ui/productionMenu";
import type { GameCommand, HudQueueEntry, HudRecord } from "./protocol";

export interface ProductionContext {
  readonly defs: DefLookup;
  readonly faction: FactionDef;
  readonly queueLimit: number;
}

export interface QueueUnitRequest {
  readonly producerId: number;
  readonly structure: StructureDef;
  readonly unitId: string;
  readonly copies: number;
}

function costOf(context: ProductionContext, unit: UnitDef): number {
  return scaled(unit.cost, modifierOf(context.faction, "unitCost"));
}

function availableGlint(hud: HudRecord): number {
  return hud.supplies - hud.committed;
}

function producerQueue(hud: HudRecord, producerId: number): HudQueueEntry[] {
  return hud.queue.filter((entry) => entry.producer === producerId);
}

function isQueuedUnit(context: ProductionContext, entry: HudQueueEntry, unit: UnitDef): boolean {
  return entry.kind === "unit" && context.defs.unitAt(entry.def)?.id === unit.id;
}

function refusal(
  context: ProductionContext,
  hud: HudRecord,
  queueLength: number,
  unit: UnitDef,
): string | undefined {
  if (queueLength >= context.queueLimit) return "Queue full";
  if (availableGlint(hud) < costOf(context, unit)) return "Not enough glint";
  return undefined;
}

function itemFor(
  context: ProductionContext,
  hud: HudRecord,
  producerId: number,
  unit: UnitDef,
): ProductionItemView {
  const queue = producerQueue(hud, producerId);
  const copies = queue.filter((entry) => isQueuedUnit(context, entry, unit));
  const reason = refusal(context, hud, queue.length, unit);
  const base = { id: unit.id, name: unit.name, cost: costOf(context, unit), queued: copies.length };
  const withProgress = copies.length > 0 ? { ...base, progress: copies[0].progress } : base;
  return reason === undefined ? withProgress : { ...withProgress, reason };
}

function trainableUnits(context: ProductionContext, structure: StructureDef): UnitDef[] {
  return structure.produces
    .filter((id) => context.faction.units.includes(id))
    .flatMap((id) => context.defs.unit(id)?.def ?? []);
}

export function producerItems(
  context: ProductionContext,
  hud: HudRecord,
  producerId: number,
  structure: StructureDef,
): ProductionItemView[] {
  return trainableUnits(context, structure).map((unit) => itemFor(context, hud, producerId, unit));
}

function affordableCopies(context: ProductionContext, hud: HudRecord, unit: UnitDef): number {
  const cost = costOf(context, unit);
  return cost > 0 ? Math.floor(availableGlint(hud) / cost) : Number.POSITIVE_INFINITY;
}

export function queueUnitCommands(
  context: ProductionContext,
  hud: HudRecord,
  { producerId, structure, unitId, copies }: QueueUnitRequest,
): GameCommand[] {
  const unit = trainableUnits(context, structure).find((candidate) => candidate.id === unitId);
  if (!unit) return [];
  const room = context.queueLimit - producerQueue(hud, producerId).length;
  const count = Math.min(copies, room, affordableCopies(context, hud, unit));
  return Array.from({ length: Math.max(count, 0) }, () => ({
    type: "queueUnit",
    player: LOCAL_PLAYER,
    producerId,
    unitId,
  }));
}
