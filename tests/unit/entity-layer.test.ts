import { afterEach, describe, expect, it, vi } from "vitest";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { RenderEntities } from "../../src/render/entityLayer";
import { meshSpec, ownerColor } from "../../src/render/meshes";
import {
  byName,
  COLOR_STRIDE,
  colorBuffer,
  disposeHarness,
  entities,
  meshes,
  normalsOf,
  positionsOf,
  setup,
  translationOf,
} from "./support/entityLayerHarness";

afterEach(disposeHarness);

describe("entity layer source meshes", () => {
  it("builds one source mesh per kind from meshSpec and instances the entities", () => {
    const { scene, layer } = setup();
    layer.sync(
      entities([
        [1, 2, 3, 0, 1, false],
        [2, 5, 1, 1, 1, false],
        [3, 4, 6, 0, 1, false],
        [4, 7, 2, 1, 2, false],
      ]),
      0,
    );
    expect(meshes(scene)).toHaveLength(2);
    const tank = byName(scene, "entity-tank");
    const spec = meshSpec("tank");
    expect(Array.from(positionsOf(tank))).toEqual(Array.from(spec.positions));
    expect(Array.from(normalsOf(tank))).toEqual(Array.from(spec.normals));
    expect(Array.from(tank.getIndices() ?? [])).toEqual(Array.from(spec.indices));
    expect(tank.thinInstanceCount).toBe(3);
    expect(byName(scene, "entity-refinery").thinInstanceCount).toBe(1);
  });

  it("places map tile (x, y) at world (x, 0, y)", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[9, 11, 3, 0, 1, false]]), 0);
    expect(translationOf(byName(scene, "entity-tank"), 0)).toEqual([11, 0, 3]);
  });

  it("colours each instance from its owner", () => {
    const { scene, layer } = setup();
    layer.sync(
      entities([
        [1, 0, 0, 1, 1, false],
        [2, 1, 4, 0, 1, false],
        [3, 2, 5, -1, 1, false],
      ]),
      0,
    );
    const colors = colorBuffer(byName(scene, "entity-tank"));
    [1, 0, -1].forEach((owner, i) => {
      const [r, g, b] = ownerColor(owner);
      expect(Array.from(colors.slice(i * COLOR_STRIDE, i * COLOR_STRIDE + COLOR_STRIDE))).toEqual(
        [r, g, b, 1].map((v) => Math.fround(v)),
      );
    });
  });
});

const tintOf = (owner: number): number[] => [...ownerColor(owner), 1].map((v) => Math.fround(v));
const slotColor = (mesh: Parameters<typeof colorBuffer>[0], slot: number): number[] =>
  Array.from(colorBuffer(mesh).slice(slot * COLOR_STRIDE, (slot + 1) * COLOR_STRIDE));

describe("entity layer lifecycle", () => {
  it("re-tints a slot taken over by an entity of another owner after shrink and regrow", () => {
    const { scene, layer } = setup();
    layer.sync(
      entities([
        [1, 0, 0, 0, 1, false],
        [2, 1, 0, 1, 1, false],
      ]),
      0,
    );
    const tank = byName(scene, "entity-tank");
    layer.sync(entities([[2, 1, 0, 1, 1, false]]), 1);
    expect(slotColor(tank, 0)).toEqual(tintOf(1));
    layer.sync(
      entities([
        [2, 1, 0, 1, 1, false],
        [3, 2, 0, 2, 1, false],
      ]),
      2,
    );
    expect(slotColor(tank, 0)).toEqual(tintOf(1));
    expect(slotColor(tank, 1)).toEqual(tintOf(2));
  });

  it("re-tints an entity that changes owner in place", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 0, 0, 0, 1, false]]), 0);
    const tank = byName(scene, "entity-tank");
    expect(slotColor(tank, 0)).toEqual(tintOf(0));
    layer.sync(entities([[1, 0, 0, 1, 1, false]]), 1);
    expect(slotColor(tank, 0)).toEqual(tintOf(1));
  });

  it("removes entities that vanish and reuses ids that return", () => {
    const { scene, layer } = setup();
    const a = [1, 3, 8, 0, 1, false] as const;
    const b = [2, 6, 2, 1, 1, false] as const;
    layer.sync(entities([a, b]), 0);
    const tank = byName(scene, "entity-tank");
    layer.sync(entities([b]), 1);
    expect(tank.thinInstanceCount).toBe(1);
    expect(translationOf(tank, 0)).toEqual([6, 0, 2]);
    expect(slotColor(tank, 0)).toEqual(tintOf(1));
    layer.sync(entities([a, b]), 2);
    expect(tank.thinInstanceCount).toBe(2);
    expect(meshes(scene)).toHaveLength(1);
  });

  it("hides a kind whose entities are all gone", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 3, 8, 0, 2, false]]), 0);
    layer.sync(entities([]), 1);
    const refinery = byName(scene, "entity-refinery");
    expect(refinery.thinInstanceCount).toBe(0);
    expect(refinery.isVisible).toBe(false);
  });

  it("shows a kind again when entities return", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 3, 8, 0, 2, false]]), 0);
    layer.sync(entities([]), 1);
    layer.sync(entities([[1, 3, 8, 0, 2, false]]), 2);
    expect(byName(scene, "entity-refinery").isVisible).toBe(true);
  });

  it("uploads both instance buffers to the GPU on every sync", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 3, 8, 0, 1, false]]), 0);
    const tank = byName(scene, "entity-tank");
    const upload = vi.spyOn(tank, "thinInstanceBufferUpdated");
    layer.sync(entities([[1, 4, 8, 1, 1, false]]), 1);
    expect(upload).toHaveBeenCalledWith("matrix");
    expect(upload).toHaveBeenCalledWith(VertexBuffer.ColorInstanceKind);
  });

  describe.each(["x", "y", "owner", "shape", "moving"] as const)("column %s", (name) => {
    const base = (): RenderEntities => entities([[1, 3, 8, 0, 1, false]]);
    const withColumn = (length: number): RenderEntities => ({
      ...base(),
      [name]: Array.from({ length }, () => (name === "moving" ? false : 0)),
    });

    it("rejects a column shorter than id", () => {
      const { layer } = setup();
      expect(() => {
        layer.sync(withColumn(0), 0);
      }).toThrow(RangeError);
    });

    it("rejects a column longer than id", () => {
      const { layer } = setup();
      expect(() => {
        layer.sync(withColumn(2), 0);
      }).toThrow(RangeError);
    });
  });

  it("disposes twice safely and rebuilds on the next sync", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 3, 8, 0, 1, true]]), 0);
    layer.dispose();
    layer.dispose();
    expect(meshes(scene)).toHaveLength(0);
    layer.sync(entities([[1, 5, 6, 0, 1, true]]), 1);
    const tank = byName(scene, "entity-tank");
    expect(meshes(scene)).toHaveLength(1);
    expect(translationOf(tank, 0)).toEqual([5, 0, 6]);
  });

  it("grows the instance buffers and never shrinks them below the live count", () => {
    const { scene, layer } = setup();
    const many = (n: number): RenderEntities =>
      entities(Array.from({ length: n }, (_, i) => [i, i, 2 * i, 0, 1, false] as const));
    const capacity = (): number => {
      const tank = byName(scene, "entity-tank");
      return colorBuffer(tank).length / COLOR_STRIDE;
    };
    layer.sync(many(3), 0);
    const small = capacity();
    expect(small).toBeGreaterThanOrEqual(3);
    layer.sync(many(20), 1);
    const doubled = capacity();
    layer.sync(many(21), 1);
    expect(capacity()).toBe(doubled);
    layer.sync(many(37), 1);
    const large = capacity();
    expect(large).toBeGreaterThanOrEqual(37);
    layer.sync(many(5), 3);
    expect(capacity()).toBe(large);
    const tank = byName(scene, "entity-tank");
    expect(tank.thinInstanceCount).toBe(5);
    expect(tank.thinInstanceGetWorldMatrices()).toHaveLength(5);
  });

  it("disposes every mesh", () => {
    const { scene, layer } = setup();
    layer.sync(
      entities([
        [1, 1, 1, 0, 0, false],
        [2, 1, 1, 0, 1, true],
      ]),
      0,
    );
    layer.dispose();
    expect(meshes(scene)).toHaveLength(0);
  });
});
