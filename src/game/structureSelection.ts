import { LOCAL_PLAYER } from "../shared/localPlayer";
import { EntityKind, type DefLookup } from "../sim/defs";
import type { FrameArea } from "../render/structureFrame";
import { percentText } from "../ui/percent";
import type { StructurePanelView } from "../ui/structurePanel";
import { ownerFromWire, type HudQueueEntry, type SnapshotMessage } from "./protocol";
import type { ShapeResolver } from "./shapeResolver";
import { livingOwnUnits } from "./selectionView";

const PERCENT = 100;
export const LAST_STRUCTURE_REASON = "Keep at least one structure";

function rowOfOwnStructure(snapshot: SnapshotMessage, id: number): number | undefined {
  const { entities } = snapshot;
  const row = entities.id.indexOf(id);
  const own = row >= 0 && ownerFromWire(entities.owner[row]) === LOCAL_PLAYER;
  return own && entities.kind[row] === EntityKind.structure ? row : undefined;
}

export function ownStructureCount(snapshot: SnapshotMessage): number {
  const { id } = snapshot.entities;
  return Array.from(id).filter((entity) => rowOfOwnStructure(snapshot, entity) !== undefined)
    .length;
}

function firstOwnStructure(snapshot: SnapshotMessage, ids: readonly number[]): number | undefined {
  return ids.find((id) => rowOfOwnStructure(snapshot, id) !== undefined);
}

export function livingSelection(snapshot: SnapshotMessage, ids: readonly number[]): number[] {
  const units = livingOwnUnits(snapshot, ids);
  if (units.length > 0) return units;
  const structure = firstOwnStructure(snapshot, ids);
  return structure === undefined ? [] : [structure];
}

function selectedRow(snapshot: SnapshotMessage, ids: readonly number[]): number | undefined {
  const rows = livingSelection(snapshot, ids).flatMap(
    (id) => rowOfOwnStructure(snapshot, id) ?? [],
  );
  return rows.at(0);
}

export function selectedStructureId(
  snapshot: SnapshotMessage,
  ids: readonly number[],
): number | undefined {
  const row = selectedRow(snapshot, ids);
  return row === undefined ? undefined : snapshot.entities.id[row];
}

export function selectedFootprint(
  snapshot: SnapshotMessage,
  ids: readonly number[],
  shapeOf: ShapeResolver,
): FrameArea | undefined {
  const row = selectedRow(snapshot, ids);
  if (row === undefined) return undefined;
  const { x, y, def, kind } = snapshot.entities;
  const footprint = shapeOf(def[row], kind[row]).footprint;
  return footprint && { x: x[row], y: y[row], w: footprint.w, h: footprint.h };
}

function queueLine(defs: DefLookup, entry: HudQueueEntry): string {
  const name = (defs.unitAt(entry.def) ?? defs.structureAt(entry.def))?.name ?? "Unknown";
  return entry.ready ? `${name} ready` : `${name} ${percentText(entry.progress)}`;
}

export function structurePanelView(
  snapshot: SnapshotMessage,
  ids: readonly number[],
  defs: DefLookup,
  refundPercent: number,
): StructurePanelView | undefined {
  const row = selectedRow(snapshot, ids);
  const def = row === undefined ? undefined : defs.structureAt(snapshot.entities.def[row]);
  if (row === undefined || !def) return undefined;
  const id = snapshot.entities.id[row];
  return {
    name: def.name,
    hp: snapshot.entities.hp[row],
    maxHp: def.hp,
    queue: snapshot.hud.queue
      .filter((entry) => entry.producer === id)
      .map((entry) => queueLine(defs, entry)),
    refund: Math.floor((def.cost * refundPercent) / PERCENT),
    ...(ownStructureCount(snapshot) <= 1 ? { sellBlocked: LAST_STRUCTURE_REASON } : {}),
  };
}
