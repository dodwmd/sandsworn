import type { StructureDef } from "../data/schema";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import { EntityKind, type DefLookup } from "../sim/defs";
import { trainsUnits } from "../sim/trainsUnits";
import type { FrameArea } from "../render/structureFrame";
import { percentText } from "../ui/percent";
import type { QueueRowView } from "../ui/queueRows";
import type { SelectionStore } from "../ui/selectionStore";
import type { RepairState, StructurePanelView } from "../ui/structurePanel";
import { ownerFromWire, type HudQueueEntry, type HudRally, type SnapshotMessage } from "./protocol";
import { producerItems, type ProductionContext } from "./productionItems";
import type { ShapeResolver } from "./shapeResolver";

const PERCENT = 100;
const LAST_STRUCTURE_REASON = "Keep at least one structure";

function isOwnStructureRow(snapshot: SnapshotMessage, row: number): boolean {
  const { owner, kind } = snapshot.entities;
  return ownerFromWire(owner[row]) === LOCAL_PLAYER && kind[row] === EntityKind.structure;
}

export function ownStructureCount(snapshot: SnapshotMessage): number {
  let count = 0;
  for (let row = 0; row < snapshot.entities.id.length; row++) {
    if (isOwnStructureRow(snapshot, row)) count++;
  }
  return count;
}

export function defOfEntity(snapshot: SnapshotMessage, id: number): number | undefined {
  const row = snapshot.entities.id.findIndex((candidate) => candidate === id);
  return row < 0 ? undefined : snapshot.entities.def[row];
}

function selectedRow(snapshot: SnapshotMessage, selection: SelectionStore): number | undefined {
  const row = snapshot.entities.id.findIndex((id) => id === selection.structure);
  return row >= 0 && isOwnStructureRow(snapshot, row) ? row : undefined;
}

export function selectedStructureId(
  snapshot: SnapshotMessage,
  selection: SelectionStore,
): number | undefined {
  const row = selectedRow(snapshot, selection);
  return row === undefined ? undefined : snapshot.entities.id[row];
}

export function selectedTrainer(
  snapshot: SnapshotMessage,
  selection: SelectionStore,
  defs: DefLookup,
): { readonly id: number; readonly structure: StructureDef } | undefined {
  const row = selectedRow(snapshot, selection);
  const structure = row === undefined ? undefined : defs.structureAt(snapshot.entities.def[row]);
  return row === undefined || !structure || !trainsUnits(structure)
    ? undefined
    : { id: snapshot.entities.id[row], structure };
}

export function selectedFootprint(
  snapshot: SnapshotMessage,
  selection: SelectionStore,
  shapeOf: ShapeResolver,
): FrameArea | undefined {
  const row = selectedRow(snapshot, selection);
  if (row === undefined) return undefined;
  const { x, y, def, kind } = snapshot.entities;
  const footprint = shapeOf(def[row], kind[row]).footprint;
  return footprint && { x: x[row], y: y[row], w: footprint.w, h: footprint.h };
}

export function selectedRally(
  snapshot: SnapshotMessage,
  selection: SelectionStore,
): HudRally | undefined {
  const id = selectedStructureId(snapshot, selection);
  return snapshot.hud.rallies.find((entry) => entry.producer === id);
}

function repairStateOf(
  snapshot: SnapshotMessage,
  id: number,
  hp: number,
  maxHp: number,
): RepairState {
  const running = snapshot.hud.repairs.find((entry) => entry.structure === id);
  if (running) return running.paused ? "paused" : "on";
  return hp >= maxHp ? "full" : "off";
}

function queueRow(defs: DefLookup, entry: HudQueueEntry): QueueRowView {
  const name = (defs.unitAt(entry.def) ?? defs.structureAt(entry.def))?.name ?? "Unknown";
  const label = entry.ready ? `${name} ready` : `${name} ${percentText(entry.progress)}`;
  return { id: entry.id, label, cancelLabel: `Cancel ${name}` };
}

export function structurePanelView(
  snapshot: SnapshotMessage,
  selection: SelectionStore,
  context: ProductionContext,
  refundPercent: number,
): StructurePanelView | undefined {
  const row = selectedRow(snapshot, selection);
  const def = row === undefined ? undefined : context.defs.structureAt(snapshot.entities.def[row]);
  if (row === undefined || !def) return undefined;
  const id = snapshot.entities.id[row];
  const rally = snapshot.hud.rallies.find((entry) => entry.producer === id);
  return {
    name: def.name,
    hp: snapshot.entities.hp[row],
    maxHp: def.hp,
    units: producerItems(context, snapshot.hud, id, def),
    queueLimit: context.queueLimit,
    queue: snapshot.hud.queue
      .filter((entry) => entry.producer === id)
      .map((entry) => queueRow(context.defs, entry)),
    canRally: trainsUnits(def),
    ...(rally ? { rally: { x: rally.x, y: rally.y } } : {}),
    repair: repairStateOf(snapshot, id, snapshot.entities.hp[row], def.hp),
    refund: Math.floor((def.cost * refundPercent) / PERCENT),
    ...(ownStructureCount(snapshot) <= 1 ? { sellBlocked: LAST_STRUCTURE_REASON } : {}),
  };
}
