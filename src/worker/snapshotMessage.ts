import type { SnapshotMessage } from "../game/protocol";
import { ONE } from "../sim/fixed";
import type { Sim } from "../sim/tick";
import type { SimEvent } from "../sim/world";

export interface OutgoingSnapshot {
  readonly message: SnapshotMessage;
  readonly transfer: ArrayBuffer[];
}

function livingRows(alive: Readonly<Uint8Array>): number[] {
  const rows: number[] = [];
  alive.forEach((flag, row) => {
    if (flag !== 0) rows.push(row);
  });
  return rows;
}

function gather<T extends Record<number, number>>(
  target: T,
  source: ArrayLike<number>,
  rows: readonly number[],
  scale = 1,
): T {
  rows.forEach((row, index) => {
    target[index] = source[row] / scale;
  });
  return target;
}

export function buildSnapshot(sim: Sim, events: readonly SimEvent[]): OutgoingSnapshot {
  const snap = sim.snapshot();
  const rows = livingRows(snap.alive);
  const count = rows.length;
  const entities = {
    id: Uint32Array.from(rows),
    x: gather(new Float32Array(count), snap.x, rows, ONE),
    y: gather(new Float32Array(count), snap.y, rows, ONE),
    hp: gather(new Int32Array(count), snap.hp, rows),
    owner: gather(new Uint8Array(count), snap.owner, rows),
    def: gather(new Uint16Array(count), snap.def, rows),
    kind: gather(new Uint8Array(count), snap.kind, rows),
  };
  const vis = new Uint8Array(0);
  const columns = [...Object.values(entities), vis];
  return {
    message: { type: "snapshot", tick: snap.tick, entities, events: [...events], vis },
    transfer: columns.map((column) => column.buffer),
  };
}
