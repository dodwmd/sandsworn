import type { FactionDef, UnitDef } from "../data/schema";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import { EntityKind, type DefLookup } from "../sim/defs";
import { modifierOf, scaled } from "../sim/production-math";
import type { ProductionItemView } from "../ui/productionMenu";
import type { HudQueueEntry, HudRecord, SnapshotMessage } from "./protocol";

export interface ProductionContext {
  readonly defs: DefLookup;
  readonly faction: FactionDef;
  readonly queueLimit: number;
}

interface Plan {
  readonly producerId?: number;
  readonly reason?: string;
}

function ownProducers(
  context: ProductionContext,
  snapshot: SnapshotMessage,
  unit: UnitDef,
): number[] {
  const { entities } = snapshot;
  const producers: number[] = [];
  entities.id.forEach((id, row) => {
    if (entities.owner[row] !== LOCAL_PLAYER || entities.kind[row] !== EntityKind.structure) return;
    if (context.defs.structureAt(entities.def[row])?.produces.includes(unit.id)) producers.push(id);
  });
  return producers;
}

function queueLengthOf(hud: HudRecord, producerId: number): number {
  return hud.queue.filter((entry) => entry.producer === producerId).length;
}

function missingProducerReason(context: ProductionContext, unit: UnitDef): string {
  const names = unit.producedBy.map((id) => context.defs.structure(id)?.def.name ?? id);
  return `Needs ${names.join(" or ")}`;
}

function planFor(
  context: ProductionContext,
  hud: HudRecord,
  snapshot: SnapshotMessage,
  unit: UnitDef,
): Plan {
  const producers = ownProducers(context, snapshot, unit);
  if (producers.length === 0) return { reason: missingProducerReason(context, unit) };
  const [shortest] = producers
    .map((id) => ({ id, length: queueLengthOf(hud, id) }))
    .sort((a, b) => a.length - b.length || a.id - b.id);
  if (shortest.length >= context.queueLimit) return { reason: "Queue full" };
  if (hud.supplies - hud.committed < costOf(context, unit)) return { reason: "Not enough glint" };
  return { producerId: shortest.id };
}

function costOf(context: ProductionContext, unit: UnitDef): number {
  return scaled(unit.cost, modifierOf(context.faction, "unitCost"));
}

function isQueuedUnit(context: ProductionContext, entry: HudQueueEntry, unit: UnitDef): boolean {
  return entry.kind === "unit" && context.defs.unitAt(entry.def)?.id === unit.id;
}

function itemFor(
  context: ProductionContext,
  hud: HudRecord,
  snapshot: SnapshotMessage,
  unit: UnitDef,
): ProductionItemView {
  const queued = hud.queue.filter((entry) => isQueuedUnit(context, entry, unit));
  const { reason } = planFor(context, hud, snapshot, unit);
  const base = { id: unit.id, name: unit.name, cost: costOf(context, unit), queued: queued.length };
  const withProgress = queued.length > 0 ? { ...base, progress: queued[0].progress } : base;
  return reason === undefined ? withProgress : { ...withProgress, reason };
}

function rosterUnits(context: ProductionContext): UnitDef[] {
  return context.faction.units.flatMap((id) => context.defs.unit(id)?.def ?? []);
}

export function productionItems(
  context: ProductionContext,
  hud: HudRecord,
  snapshot: SnapshotMessage,
): ProductionItemView[] {
  return rosterUnits(context).map((unit) => itemFor(context, hud, snapshot, unit));
}

export function producerFor(
  context: ProductionContext,
  hud: HudRecord,
  snapshot: SnapshotMessage,
  unitId: string,
): number | undefined {
  const unit = rosterUnits(context).find((candidate) => candidate.id === unitId);
  return unit && planFor(context, hud, snapshot, unit).producerId;
}
