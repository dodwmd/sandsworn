import { EntityKind } from "../sim/defs";
import { VISIBLE } from "../shared/fogState";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

export interface StructureCounts {
  readonly enemy: number;
  readonly own: number;
}

export interface EnemyStructureLedger {
  observe(snapshot: SnapshotMessage): StructureCounts;
}

function structureRows(snapshot: SnapshotMessage): number[] {
  const { id, kind } = snapshot.entities;
  return Array.from(id.keys()).filter((row) => kind[row] === EntityKind.structure);
}

function groundIsInSight(vis: Uint8Array, tile: number): boolean {
  return vis.length === 0 || vis[tile] === VISIBLE;
}

function destroyedIds(snapshot: SnapshotMessage): number[] {
  return snapshot.events.flatMap((event) =>
    event.type === "structureDestroyed" && typeof event.id === "number" ? [event.id] : [],
  );
}

export function createEnemyStructureLedger(mapWidth: number): EnemyStructureLedger {
  const remembered = new Map<number, number>();
  const rememberSeen = (snapshot: SnapshotMessage, rows: readonly number[]): number => {
    const { id, owner, x, y } = snapshot.entities;
    let own = 0;
    for (const row of rows) {
      if (ownerFromWire(owner[row]) === LOCAL_PLAYER) own++;
      else if (ownerFromWire(owner[row]) >= 0) {
        remembered.set(id[row], Math.floor(y[row]) * mapWidth + Math.floor(x[row]));
      }
    }
    return own;
  };
  const forgetGone = (snapshot: SnapshotMessage, seen: ReadonlySet<number>): void => {
    for (const gone of destroyedIds(snapshot)) remembered.delete(gone);
    for (const [id, tile] of remembered) {
      if (!seen.has(id) && groundIsInSight(snapshot.vis, tile)) remembered.delete(id);
    }
  };
  return {
    observe(snapshot) {
      const rows = structureRows(snapshot);
      const own = rememberSeen(snapshot, rows);
      forgetGone(snapshot, new Set(rows.map((row) => snapshot.entities.id[row])));
      return { enemy: remembered.size, own };
    },
  };
}
