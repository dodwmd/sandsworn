import { NO_LEGS } from "./legRows";
import type { DisturbanceColumns, HudRecord, SnapshotMessage } from "../../../src/game/protocol";

export const EMPTY_HUD: HudRecord = {
  supplies: 0,
  committed: 0,
  powerProduced: 0,
  powerUsed: 0,
  queue: [],
  rallies: [],
  repairs: [],
  queuedLegs: NO_LEGS,
};

export const EMPTY_DISTURBANCE: DisturbanceColumns = {
  x: new Uint16Array(0),
  y: new Uint16Array(0),
  remaining: new Uint16Array(0),
};

export interface Row {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly owner?: number;
  readonly kind?: number;
  readonly def?: number;
  readonly order?: number;
  readonly hp?: number;
  readonly state?: number;
  readonly cargo?: number;
  readonly carriedBy?: number;
}

export function snapshotOfRows(tick: number, rows: readonly Row[]): SnapshotMessage {
  return {
    type: "snapshot",
    tick,
    entities: {
      id: Uint32Array.from(rows, (r) => r.id),
      x: Float32Array.from(rows, (r) => r.x),
      y: Float32Array.from(rows, (r) => r.y),
      hp: Int32Array.from(rows, (r) => r.hp ?? 1),
      owner: Uint8Array.from(rows, (r) => r.owner ?? 0),
      def: Uint16Array.from(rows, (r) => r.def ?? 0),
      kind: Uint8Array.from(rows, (r) => r.kind ?? 1),
      order: Uint8Array.from(rows, (r) => r.order ?? 0),
      state: Uint8Array.from(rows, (r) => r.state ?? 0),
      cargo: Int32Array.from(rows, (r) => r.cargo ?? 0),
      carriedBy: Int32Array.from(rows, (r) => r.carriedBy ?? -1),
    },
    events: [],
    vis: new Uint8Array(0),
    glint: new Int32Array(0),
    disturbance: EMPTY_DISTURBANCE,
    slabs: new Int32Array(0),
    hud: EMPTY_HUD,
  };
}
