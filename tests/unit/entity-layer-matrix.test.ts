import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bakeWalkCycle,
  bakeWalkNormals,
  frameAt,
  WALK_FRAME_COUNT,
} from "../../src/render/infantry";
import {
  byName,
  disposeHarness,
  entities,
  matrixData,
  normalsOf,
  positionsOf,
  setup,
} from "./support/entityLayerHarness";

afterEach(disposeHarness);

const MATRIX_STRIDE = 16;
const TANK = 1;

function expectedMatrix(x: number, y: number): number[] {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, y, 1];
}

describe("entity layer instance matrices", () => {
  it("writes a pure translation per slot and leaves unused slots untouched", () => {
    const { scene, layer } = setup();
    layer.sync(
      entities([
        [1, 3, 4, 0, TANK, false],
        [2, 5, 6, 0, TANK, false],
        [3, 7, 8, 0, TANK, false],
      ]),
      0,
    );
    const data = Array.from(matrixData(byName(scene, "entity-tank")));
    const expected = [...expectedMatrix(3, 4), ...expectedMatrix(5, 6), ...expectedMatrix(7, 8)];
    expect(data.slice(0, 3 * MATRIX_STRIDE)).toEqual(expected);
    expect(data.slice(3 * MATRIX_STRIDE).every((v) => v === 0)).toBe(true);
  });

  it("rewrites a reused slot completely after the count shrinks and regrows", () => {
    const { scene, layer } = setup();
    const row = (x: number): readonly [number, number, number, number, number, boolean] => [
      1,
      x,
      x + 1,
      0,
      TANK,
      false,
    ];
    layer.sync(entities([row(1), row(2), row(3)]), 0);
    layer.sync(entities([row(9)]), 1);
    layer.sync(entities([row(9), row(4), row(5)]), 2);
    const data = Array.from(matrixData(byName(scene, "entity-tank")));
    expect(data.slice(0, 3 * MATRIX_STRIDE)).toEqual([
      ...expectedMatrix(9, 10),
      ...expectedMatrix(4, 5),
      ...expectedMatrix(5, 6),
    ]);
  });
});

describe("entity layer bounds refresh and first walk frame", () => {
  it("refreshes thin instance bounds only while instances are drawn", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 3, 4, 0, TANK, false]]), 0);
    const tank = byName(scene, "entity-tank");
    const refresh = vi.spyOn(tank, "thinInstanceRefreshBoundingInfo");
    layer.sync(entities([[1, 3, 4, 0, TANK, false]]), 1);
    expect(refresh).toHaveBeenCalledTimes(1);
    layer.sync(entities([]), 2);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each(Array.from({ length: WALK_FRAME_COUNT }, (_, frame) => frame))(
    "applies walk frame %i on the very first sync",
    (frame) => {
      const { scene, layer } = setup();
      expect(frameAt(frame, 0.125, WALK_FRAME_COUNT)).toBe(frame);
      layer.sync(entities([[1, 3, 4, 0, 0, true]]), frame);
      const walking = byName(scene, "entity-infantry");
      expect(Array.from(positionsOf(walking))).toEqual(
        Array.from(bakeWalkCycle(WALK_FRAME_COUNT)[frame] ?? []),
      );
      expect(Array.from(normalsOf(walking))).toEqual(
        Array.from(bakeWalkNormals(WALK_FRAME_COUNT)[frame] ?? []),
      );
    },
  );
});
