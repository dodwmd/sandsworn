import { EntityKind } from "../sim/defs";
import { VISIBLE } from "../shared/fogState";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

export interface StructureCounts {
  readonly enemy: number;
  readonly own: number;
  readonly everSeen: boolean;
  readonly ownPeak: number;
}

interface Footprint {
  readonly w: number;
  readonly h: number;
}

export interface LedgerSetup {
  readonly mapWidth: number;
  readonly footprintOf: (def: number) => Footprint;
}

export interface EnemyStructureLedger {
  observe(snapshot: SnapshotMessage): StructureCounts;
}

interface Anchored extends Footprint {
  readonly x: number;
  readonly y: number;
}

function anyTileInSight(vis: Uint8Array, mapWidth: number, site: Anchored): boolean {
  if (vis.length === 0) return true;
  for (let y = site.y; y < site.y + site.h; y++) {
    for (let x = site.x; x < site.x + site.w; x++) {
      if (vis[y * mapWidth + x] === VISIBLE) return true;
    }
  }
  return false;
}

function anchoredAt(snapshot: SnapshotMessage, row: number, size: Footprint): Anchored {
  const { x, y } = snapshot.entities;
  return { x: Math.floor(x[row]), y: Math.floor(y[row]), ...size };
}

function isEnemySeat(owner: number): boolean {
  return owner >= 0 && owner !== LOCAL_PLAYER;
}

function ownerRows(snapshot: SnapshotMessage): { own: number[]; enemy: number[] } {
  const { id, kind, owner } = snapshot.entities;
  const rows = Array.from(id.keys()).filter((row) => kind[row] === EntityKind.structure);
  return {
    own: rows.filter((row) => ownerFromWire(owner[row]) === LOCAL_PLAYER),
    enemy: rows.filter((row) => isEnemySeat(ownerFromWire(owner[row]))),
  };
}

function enemyDestroyedAnchors(snapshot: SnapshotMessage): Anchored[] {
  return snapshot.events.flatMap((event) => {
    const { type, owner, x, y } = event;
    const located = typeof x === "number" && typeof y === "number";
    const enemy = typeof owner === "number" && isEnemySeat(owner);
    return type === "structureDestroyed" && located && enemy ? [{ x, y, w: 1, h: 1 }] : [];
  });
}

export function createEnemyStructureLedger(setup: LedgerSetup): EnemyStructureLedger {
  const { mapWidth, footprintOf } = setup;
  const remembered = new Map<number, Anchored>();
  const keyOf = (site: Anchored): number => site.y * mapWidth + site.x;
  let everSeen = false;
  let ownPeak = 0;
  return {
    observe(snapshot) {
      const rows = ownerRows(snapshot);
      const inSight = new Set<number>();
      for (const row of rows.enemy) {
        const site = anchoredAt(snapshot, row, footprintOf(snapshot.entities.def[row]));
        remembered.set(keyOf(site), site);
        inSight.add(keyOf(site));
      }
      for (const site of enemyDestroyedAnchors(snapshot)) remembered.delete(keyOf(site));
      for (const [key, site] of remembered) {
        if (!inSight.has(key) && anyTileInSight(snapshot.vis, mapWidth, site)) {
          remembered.delete(key);
        }
      }
      everSeen ||= remembered.size > 0;
      ownPeak = Math.max(ownPeak, rows.own.length);
      return { enemy: remembered.size, own: rows.own.length, everSeen, ownPeak };
    },
  };
}
