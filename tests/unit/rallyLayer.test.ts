import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRallyLayer } from "../../src/render/rallyLayer";
import { rallyFlagGeometry } from "../../src/render/rallyFlagGeometry";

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

function flagMesh(scene: Scene): Mesh {
  const mesh = scene.getMeshByName("rally-flags") as Mesh | null;
  if (!mesh) throw new Error("no rally flag mesh");
  return mesh;
}

function translations(scene: Scene): number[][] {
  const mesh = flagMesh(scene);
  return mesh
    .thinInstanceGetWorldMatrices()
    .slice(0, mesh.thinInstanceCount)
    .map((m) => [m.m[12], m.m[14]]);
}

describe("rally flag geometry", () => {
  it("stands upright on the cell: a pole and a pennant above the ground", () => {
    const { positions, indices } = rallyFlagGeometry();
    const heights: number[] = [];
    for (let at = 1; at < (positions?.length ?? 0); at += 3) heights.push(positions?.[at] ?? 0);
    expect(Math.min(...heights)).toBeLessThan(0.1);
    expect(Math.max(...heights)).toBeGreaterThan(0.8);
    expect(indices?.length).toBeGreaterThan(0);
    expect((indices?.length ?? 0) % 3).toBe(0);
  });
});

describe("rally layer", () => {
  it("starts with no flag drawn", () => {
    const scene = newScene();
    createRallyLayer(scene);
    expect(flagMesh(scene).isVisible).toBe(false);
  });

  it("plants one flag at the centre of each rally cell", () => {
    const scene = newScene();
    const layer = createRallyLayer(scene);
    layer.sync([
      { x: 4, y: 7 },
      { x: 0, y: 0 },
    ]);
    expect(flagMesh(scene).thinInstanceCount).toBe(2);
    expect(flagMesh(scene).isVisible).toBe(true);
    expect(translations(scene)).toEqual([
      [4.5, 7.5],
      [0.5, 0.5],
    ]);
  });

  it("moves with a changed rally and hides when nothing is selected", () => {
    const scene = newScene();
    const layer = createRallyLayer(scene);
    layer.sync([{ x: 1, y: 1 }]);
    layer.sync([{ x: 2, y: 3 }]);
    expect(translations(scene)).toEqual([[2.5, 3.5]]);
    layer.sync([]);
    expect(flagMesh(scene).isVisible).toBe(false);
  });

  it("uploads nothing while the flags have not changed", () => {
    const scene = newScene();
    const layer = createRallyLayer(scene);
    layer.sync([{ x: 1, y: 1 }]);
    const upload = vi.spyOn(flagMesh(scene), "thinInstanceBufferUpdated");
    layer.sync([{ x: 1, y: 1 }]);
    expect(upload).not.toHaveBeenCalled();
    layer.sync([{ x: 1, y: 2 }]);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("grows past its first capacity", () => {
    const scene = newScene();
    const layer = createRallyLayer(scene);
    const cells = Array.from({ length: 40 }, (_, at) => ({ x: at, y: at }));
    layer.sync(cells);
    expect(flagMesh(scene).thinInstanceCount).toBe(40);
    expect(translations(scene)[39]).toEqual([39.5, 39.5]);
  });

  it("removes its mesh on dispose", () => {
    const scene = newScene();
    createRallyLayer(scene).dispose();
    expect(scene.getMeshByName("rally-flags")).toBeNull();
  });
});
