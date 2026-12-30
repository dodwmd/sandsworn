import type { StructureDef } from "../data/schema";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import { EntityKind } from "../sim/defs";
import type { ProductionItemView } from "../ui/productionMenu";
import type { ProductionContext } from "./productionItems";
import type { HudQueueEntry, HudRecord, SnapshotMessage } from "./protocol";

function ownedStructureIds(context: ProductionContext, snapshot: SnapshotMessage): Set<string> {
  const { entities } = snapshot;
  const owned = new Set<string>();
  entities.id.forEach((_, row) => {
    if (entities.owner[row] !== LOCAL_PLAYER || entities.kind[row] !== EntityKind.structure) return;
    const structure = context.defs.structureAt(entities.def[row]);
    if (structure) owned.add(structure.id);
  });
  return owned;
}

function rosterStructures(context: ProductionContext): StructureDef[] {
  return context.faction.structures.flatMap((id) => context.defs.structure(id)?.def ?? []);
}

function structureEntries(hud: HudRecord): HudQueueEntry[] {
  return hud.queue.filter((entry) => entry.kind === "structure");
}

function queuedCopies(
  context: ProductionContext,
  hud: HudRecord,
  structure: StructureDef,
): HudQueueEntry[] {
  const index = context.defs.structure(structure.id)?.index;
  return structureEntries(hud).filter((entry) => entry.def === index);
}

function missingPrerequisites(
  context: ProductionContext,
  structure: StructureDef,
  owned: ReadonlySet<string>,
): string[] {
  return structure.requires
    .filter((id) => !owned.has(id))
    .map((id) => context.defs.structure(id)?.def.name ?? id);
}

function refusal(
  context: ProductionContext,
  hud: HudRecord,
  owned: ReadonlySet<string>,
  structure: StructureDef,
): string | undefined {
  const missing = missingPrerequisites(context, structure, owned);
  if (missing.length > 0) return `Needs ${missing.join(" and ")}`;
  if (structureEntries(hud).length >= context.queueLimit) return "Queue full";
  if (hud.supplies - hud.committed < structure.cost) return "Not enough glint";
  return undefined;
}

function itemFor(
  context: ProductionContext,
  hud: HudRecord,
  owned: ReadonlySet<string>,
  structure: StructureDef,
): ProductionItemView {
  const copies = queuedCopies(context, hud, structure);
  const ready = copies.some((entry) => entry.ready);
  const building = copies.find((entry) => !entry.ready) ?? copies[0];
  const reason = ready ? undefined : refusal(context, hud, owned, structure);
  const base = {
    id: structure.id,
    name: structure.name,
    cost: structure.cost,
    power: structure.power,
    queued: copies.length,
    ready,
  };
  const withProgress = copies.length > 0 ? { ...base, progress: building.progress } : base;
  return reason === undefined ? withProgress : { ...withProgress, reason };
}

function isAllowed(context: ProductionContext, structure: StructureDef): boolean {
  return structure.factionOnly === undefined || structure.factionOnly === context.faction.id;
}

export function structureItems(
  context: ProductionContext,
  hud: HudRecord,
  snapshot: SnapshotMessage,
): ProductionItemView[] {
  const owned = ownedStructureIds(context, snapshot);
  return rosterStructures(context)
    .filter((structure) => isAllowed(context, structure))
    .map((structure) => itemFor(context, hud, owned, structure));
}

export function readyStructure(
  context: ProductionContext,
  hud: HudRecord,
  structureId: string,
): boolean {
  const structure = context.defs.structure(structureId)?.def;
  return structure !== undefined && queuedCopies(context, hud, structure).some((e) => e.ready);
}

export function structureFootprint(
  context: ProductionContext,
  structureId: string,
): StructureDef["footprint"] | undefined {
  return context.defs.structure(structureId)?.def.footprint;
}

export function queuedStructureCount(
  context: ProductionContext,
  hud: HudRecord,
  structureId: string,
): number {
  const structure = context.defs.structure(structureId)?.def;
  return structure === undefined ? 0 : queuedCopies(context, hud, structure).length;
}

export function firstReadyStructureId(
  context: ProductionContext,
  hud: HudRecord,
): string | undefined {
  const entry = structureEntries(hud).find((queued) => queued.ready);
  return entry && context.defs.structureAt(entry.def)?.id;
}
