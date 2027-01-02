import { EntityKind } from "../sim/defs";
import type { UnitChanges } from "../ui/unitChangeSet";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

const DEATH_EVENTS: readonly string[] = [
  "unitDied",
  "unitDevoured",
  "courierLeft",
  "structureDestroyed",
  "structureSold",
];

function ownPresent(snapshot: SnapshotMessage, player: number, wanted: number): number[] {
  const { id, owner, kind } = snapshot.entities;
  return Array.from(id).filter(
    (_, row) => kind[row] === wanted && ownerFromWire(owner[row]) === player,
  );
}

function ownDeaths(snapshot: SnapshotMessage, player: number): number[] {
  return snapshot.events
    .filter((event) => DEATH_EVENTS.includes(event.type) && event.owner === player)
    .map((event) => Number(event.id));
}

export function unitChangesOf(snapshot: SnapshotMessage, player: number): UnitChanges {
  return {
    present: ownPresent(snapshot, player, EntityKind.unit),
    structures: ownPresent(snapshot, player, EntityKind.structure),
    died: ownDeaths(snapshot, player),
  };
}
