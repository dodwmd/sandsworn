import type { HudRecord, SnapshotMessage } from "../../../src/game/protocol";

export const EMPTY_HUD: HudRecord = {
  supplies: 0,
  committed: 0,
  powerProduced: 0,
  powerUsed: 0,
  queue: [],
};

export interface Row {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly owner?: number;
  readonly kind?: number;
  readonly def?: number;
  readonly order?: number;
}

export function snapshotOfRows(tick: number, rows: readonly Row[]): SnapshotMessage {
  const count = rows.length;
  return {
    type: "snapshot",
    tick,
    entities: {
      id: Uint32Array.from(rows, (r) => r.id),
      x: Float32Array.from(rows, (r) => r.x),
      y: Float32Array.from(rows, (r) => r.y),
      hp: new Int32Array(count).fill(1),
      owner: Uint8Array.from(rows, (r) => r.owner ?? 0),
      def: Uint16Array.from(rows, (r) => r.def ?? 0),
      kind: Uint8Array.from(rows, (r) => r.kind ?? 1),
      order: Uint8Array.from(rows, (r) => r.order ?? 0),
      state: new Uint8Array(count),
      cargo: new Int32Array(count),
      rallyX: new Int16Array(count),
      rallyY: new Int16Array(count),
    },
    events: [],
    vis: new Uint8Array(0),
    hud: EMPTY_HUD,
  };
}
