import { EntityKind } from "../sim/defs";
import type { UnitChanges } from "../ui/unitChanges";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

const DEATH_EVENTS: readonly string[] = ["unitDied", "unitDevoured"];

function ownUnitsPresent(snapshot: SnapshotMessage, player: number): number[] {
  const { id, owner, kind } = snapshot.entities;
  return Array.from(id).filter(
    (_, row) => kind[row] === EntityKind.unit && ownerFromWire(owner[row]) === player,
  );
}

function ownDeaths(snapshot: SnapshotMessage, player: number): number[] {
  return snapshot.events
    .filter((event) => DEATH_EVENTS.includes(event.type) && event.owner === player)
    .map((event) => Number(event.id));
}

export function unitChangesOf(snapshot: SnapshotMessage, player: number): UnitChanges {
  return { present: ownUnitsPresent(snapshot, player), died: ownDeaths(snapshot, player) };
}
