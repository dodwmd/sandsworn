import { afterEach, describe, expect, it } from "vitest";
import type { RenderEntities } from "../../src/render/entityLayer";
import { entityShape, type EntityShape } from "../../src/render/entityShape";
import { boundingBox } from "../../src/render/meshes";
import {
  byName,
  disposeHarness,
  meshes,
  positionsOf,
  setup,
  translationOf,
} from "./support/entityLayerHarness";

afterEach(disposeHarness);

function rows(...placed: readonly (readonly [EntityShape, number, number])[]): RenderEntities {
  return {
    id: placed.map((_, i) => i),
    x: placed.map((p) => p[1]),
    y: placed.map((p) => p[2]),
    owner: placed.map(() => 0),
    shape: placed.map((p) => p[0]),
    moving: placed.map(() => false),
  };
}

describe("footprint-sized structures", () => {
  it("places a structure by its top-left tile, centred on the footprint", () => {
    const { scene, layer } = setup();
    layer.sync(rows([entityShape("factory", { w: 3, h: 2 }), 10, 20]), 0);
    expect(translationOf(byName(scene, "entity-factory-3x2"), 0)).toEqual([11.5, 0, 21]);
  });

  it("centres odd footprints on the half tile in both axes", () => {
    const { scene, layer } = setup();
    layer.sync(
      rows(
        [entityShape("barracks", { w: 2, h: 3 }), 6, 4],
        [entityShape("yard", { w: 3, h: 3 }), 10, 20],
      ),
      0,
    );
    expect(translationOf(byName(scene, "entity-barracks-2x3"), 0)).toEqual([7, 0, 5.5]);
    expect(translationOf(byName(scene, "entity-yard-3x3"), 0)).toEqual([11.5, 0, 21.5]);
  });

  it("spans exactly the footprint tiles", () => {
    const { scene, layer } = setup();
    layer.sync(rows([entityShape("yard", { w: 3, h: 4 }), 0, 0]), 0);
    const box = boundingBox(positionsOf(byName(scene, "entity-yard-3x4")));
    expect([box.min[0], box.max[0], box.min[2], box.max[2]]).toEqual([-1.5, 1.5, -2, 2]);
  });

  it("batches the same mesh with different footprints separately", () => {
    const { scene, layer } = setup();
    layer.sync(
      rows(
        [entityShape("power", { w: 2, h: 2 }), 1, 1],
        [entityShape("power", { w: 1, h: 3 }), 5, 5],
        [entityShape("power", { w: 2, h: 2 }), 8, 2],
      ),
      0,
    );
    expect(
      meshes(scene)
        .map((m) => m.name)
        .sort((a, b) => a.localeCompare(b)),
    ).toEqual(["entity-power-1x3", "entity-power-2x2"]);
    expect(byName(scene, "entity-power-2x2").thinInstanceCount).toBe(2);
  });

  it("keeps units centred on their own position", () => {
    const { scene, layer } = setup();
    layer.sync(rows([entityShape("buggy"), 4.25, 7.5]), 0);
    expect(translationOf(byName(scene, "entity-buggy"), 0)).toEqual([4.25, 0, 7.5]);
  });
});
