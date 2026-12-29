import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSelectionLayer, RING_SCALE } from "../../src/render/selectionLayer";

const engines: NullEngine[] = [];

function newScene(): Scene {
  const engine = new NullEngine();
  engines.push(engine);
  return new Scene(engine);
}

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

const NAME = "selection-rings";
const at = (x: number, y: number): { x: number; y: number } => ({ x, y });

function ringMesh(scene: Scene): Mesh {
  const mesh = scene.getMeshByName(NAME) as Mesh | null;
  if (!mesh) throw new Error("no ring mesh");
  return mesh;
}

function translations(scene: Scene): number[][] {
  const mesh = ringMesh(scene);
  return mesh
    .thinInstanceGetWorldMatrices()
    .slice(0, mesh.thinInstanceCount)
    .map((m) => [m.m[12], m.m[14]]);
}

describe("selection layer", () => {
  it("starts with nothing drawn", () => {
    const scene = newScene();
    createSelectionLayer(scene);
    expect(ringMesh(scene).isVisible).toBe(false);
  });

  it("draws one instanced ring per selected unit that has a position", () => {
    const scene = newScene();
    const layer = createSelectionLayer(scene);
    const positions = new Map([
      [4, at(10.5, 20.5)],
      [7, at(3.25, 8.75)],
    ]);
    layer.sync([99, 4, 7], positions);
    expect(ringMesh(scene).thinInstanceCount).toBe(2);
    expect(ringMesh(scene).isVisible).toBe(true);
    expect(translations(scene)).toEqual([
      [10.5, 20.5],
      [3.25, 8.75],
    ]);
  });

  it("follows a unit as its position changes and hides when emptied", () => {
    const scene = newScene();
    const layer = createSelectionLayer(scene);
    layer.sync([4], new Map([[4, at(1, 1)]]));
    layer.sync([4], new Map([[4, at(2, 3)]]));
    expect(translations(scene)).toEqual([[2, 3]]);
    layer.sync([], new Map());
    expect(ringMesh(scene).isVisible).toBe(false);
  });

  it("uploads again when a ring moves along either axis", () => {
    const scene = newScene();
    const layer = createSelectionLayer(scene);
    layer.sync([4], new Map([[4, at(5, 6)]]));
    const upload = vi.spyOn(ringMesh(scene), "thinInstanceBufferUpdated");
    layer.sync([4], new Map([[4, at(6, 6)]]));
    expect(upload).toHaveBeenCalledTimes(1);
    layer.sync([4], new Map([[4, at(6, 7)]]));
    expect(upload).toHaveBeenCalledTimes(2);
    expect(translations(scene)).toEqual([[6, 7]]);
  });

  it("uploads nothing when the rings have not moved", () => {
    const scene = newScene();
    const layer = createSelectionLayer(scene);
    const positions = new Map([[4, at(5, 6)]]);
    layer.sync([4], positions);
    const upload = vi.spyOn(ringMesh(scene), "thinInstanceBufferUpdated");
    layer.sync([4], positions);
    layer.sync([4], new Map([[4, at(5, 6)]]));
    expect(upload).not.toHaveBeenCalled();
  });

  it("grows past its first capacity", () => {
    const scene = newScene();
    const layer = createSelectionLayer(scene);
    const ids = Array.from({ length: 40 }, (_, i) => i);
    layer.sync(ids, new Map(ids.map((id) => [id, at(id, id)])));
    expect(ringMesh(scene).thinInstanceCount).toBe(40);
    expect(translations(scene)[39]).toEqual([39, 39]);
  });

  it("keeps rings unpickable and above the ground", () => {
    const scene = newScene();
    const layer = createSelectionLayer(scene);
    layer.sync([1], new Map([[1, at(1, 1)]]));
    const box = ringMesh(scene).getBoundingInfo().boundingBox;
    expect(box.minimum.y).toBeGreaterThan(0);
    expect(ringMesh(scene).isPickable).toBe(false);
  });

  it("scales each ring to the ring size", () => {
    const scene = newScene();
    const layer = createSelectionLayer(scene);
    layer.sync([1], new Map([[1, at(5, 5)]]));
    const [matrix] = ringMesh(scene).thinInstanceGetWorldMatrices();
    expect([matrix.m[0], matrix.m[10]]).toEqual([Math.fround(RING_SCALE), Math.fround(RING_SCALE)]);
  });

  it("keeps the bounding box around the rings so they are not culled", () => {
    const scene = newScene();
    const layer = createSelectionLayer(scene);
    layer.sync([1], new Map([[1, at(50, 60)]]));
    const box = ringMesh(scene).getBoundingInfo().boundingBox;
    expect(box.maximumWorld.x).toBeGreaterThan(50);
    expect(box.maximumWorld.z).toBeGreaterThan(60);
  });

  it("removes its mesh on dispose", () => {
    const scene = newScene();
    createSelectionLayer(scene).dispose();
    expect(scene.getMeshByName(NAME)).toBeNull();
  });
});
