import { afterEach, describe, expect, it } from "vitest";
import type { SnapshotMessage } from "../../src/game/protocol";
import { SnapshotBuffer } from "../../src/game/interp";
import { snapshotToRenderEntities } from "../../src/game/snapshotRender";
import { NEUTRAL_COLOR, ownerColor } from "../../src/render/meshes";
import { EMPTY_DISTURBANCE, EMPTY_HUD } from "./support/snapshotFixtures";
import { shapeByKind, SHAPES_BY_INDEX } from "./support/kindShapes";
import {
  byName,
  COLOR_STRIDE,
  colorBuffer,
  disposeHarness,
  setup,
} from "./support/entityLayerHarness";

afterEach(disposeHarness);

const WIRE_NEUTRAL = 255;
const TANK_KIND = 1;
const X_OF_ROW = [0.5, 2.25, -3.75, 6.125];
const Y_OF_ROW = [0.25, 3.75, -6.5, 9.375];

function snapshotOf(
  owners: readonly number[],
  kindOf: (row: number) => number = (row) => row % 3,
): SnapshotMessage {
  const count = owners.length;
  return {
    type: "snapshot",
    tick: 1,
    entities: {
      id: Uint32Array.from(owners, (_, i) => i + 10),
      x: Float32Array.from(owners, (_, i) => X_OF_ROW[i] ?? i * 2 + 0.5),
      y: Float32Array.from(owners, (_, i) => Y_OF_ROW[i] ?? i * 3 + 0.25),
      hp: new Int32Array(count).fill(1),
      owner: Uint8Array.from(owners),
      def: new Uint16Array(count),
      kind: Uint8Array.from(owners, (_, i) => kindOf(i)),
      order: new Uint8Array(count),
      state: new Uint8Array(count),
      cargo: new Int32Array(count),
      carriedBy: new Int32Array(count).fill(-1),
    },
    events: [],
    vis: new Uint8Array(0),
    glint: new Int32Array(0),
    disturbance: EMPTY_DISTURBANCE,
    slabs: new Int32Array(0),
    hud: EMPTY_HUD,
  };
}

function colorAt(slot: number, owners: readonly number[]): number[] {
  const { scene, layer } = setup();
  layer.sync(render(snapshotOf(owners, () => TANK_KIND)), 0);
  const at = slot * COLOR_STRIDE;
  return Array.from(colorBuffer(byName(scene, "entity-tank")).slice(at, at + 3));
}

function render(snapshot: SnapshotMessage): ReturnType<typeof snapshotToRenderEntities> {
  const buffer = new SnapshotBuffer();
  buffer.push(snapshot);
  return snapshotToRenderEntities(snapshot, buffer.view(1), shapeByKind);
}

const fround = (rgb: readonly number[]): number[] => rgb.map((v) => Math.fround(v));

describe("snapshotToRenderEntities", () => {
  it("renders a wire owner 255 entity with the neutral colour", () => {
    expect(colorAt(0, [WIRE_NEUTRAL])).toEqual(fround(NEUTRAL_COLOR));
  });

  it("keeps faction owners 0 and 254 on their faction colours", () => {
    const owners = [0, 254, WIRE_NEUTRAL];
    expect(colorAt(0, owners)).toEqual(fround(ownerColor(0)));
    expect(colorAt(1, owners)).toEqual(fround(ownerColor(254)));
    expect(colorAt(1, owners)).not.toEqual(fround(NEUTRAL_COLOR));
    expect(colorAt(2, owners)).toEqual(fround(NEUTRAL_COLOR));
  });

  it("maps owners to -1 and copies the other columns by row", () => {
    const rows = render(snapshotOf([3, WIRE_NEUTRAL, 7, 9]));
    expect(rows.owner).toEqual([3, -1, 7, 9]);
    expect(rows.id).toEqual([10, 11, 12, 13]);
    expect(rows.x).toEqual(X_OF_ROW);
    expect(rows.y).toEqual(Y_OF_ROW);
    expect(rows.shape).toEqual([0, 1, 2, 0].map((kind) => SHAPES_BY_INDEX[kind]));
    expect(rows.moving).toEqual([false, false, false, false]);
  });

  it("resolves each shape from the def and wire kind columns", () => {
    const base = snapshotOf([0, 0]);
    const snapshot: SnapshotMessage = {
      ...base,
      entities: {
        ...base.entities,
        def: Uint16Array.from([7, 3]),
        kind: Uint8Array.from([2, 1]),
      },
    };
    const calls: number[][] = [];
    const buffer = new SnapshotBuffer();
    buffer.push(snapshot);
    snapshotToRenderEntities(snapshot, buffer.view(1), (def, kind) => {
      calls.push([def, kind]);
      return SHAPES_BY_INDEX[0];
    });
    expect(calls).toEqual([
      [7, 2],
      [3, 1],
    ]);
  });

  it("takes positions and moving flags from the frame view by entity id", () => {
    const first = snapshotOf([1, 2, 3]);
    const base = snapshotOf([1, 2, 3]);
    const second: SnapshotMessage = {
      ...base,
      tick: 2,
      entities: {
        ...base.entities,
        x: Float32Array.from([4.5, 2.25, -3.75]),
        y: Float32Array.from([4.25, 5.75, -6.5]),
      },
    };
    const buffer = new SnapshotBuffer();
    buffer.push(first);
    buffer.push(second);
    const rows = snapshotToRenderEntities(second, buffer.view(0.5), shapeByKind);
    expect(rows.x).toEqual([2.5, 2.25, -3.75]);
    expect(rows.y).toEqual([2.25, 4.75, -6.5]);
    expect(rows.moving).toEqual([true, true, false]);
  });

  it("rejects a frame view that lacks an entity of the snapshot", () => {
    const snapshot = snapshotOf([1]);
    expect(() =>
      snapshotToRenderEntities(snapshot, { positions: new Map(), moving: new Set() }, shapeByKind),
    ).toThrow(/entity 10 is in the snapshot/);
  });
});
