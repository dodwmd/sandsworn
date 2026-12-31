import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRallyMarker } from "../../src/render/rallyMarker";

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
  const mesh = scene.getMeshByName("rally-marker") as Mesh | null;
  if (!mesh) throw new Error("no rally marker mesh");
  return mesh;
}

describe("rally marker", () => {
  it("is hidden until shown", () => {
    const scene = newScene();
    createRallyMarker(scene);
    expect(flagMesh(scene).isVisible).toBe(false);
  });

  it("stands at the centre of the rally cell", () => {
    const scene = newScene();
    createRallyMarker(scene).show(12, 30);
    const [matrix] = flagMesh(scene).thinInstanceGetWorldMatrices();
    expect([flagMesh(scene).isVisible, matrix.m[12], matrix.m[14]]).toEqual([true, 12.5, 30.5]);
  });

  it("moves to a new cell and hides again", () => {
    const scene = newScene();
    const marker = createRallyMarker(scene);
    marker.show(1, 1);
    marker.show(5, 6);
    const [matrix] = flagMesh(scene).thinInstanceGetWorldMatrices();
    expect([matrix.m[12], matrix.m[14]]).toEqual([5.5, 6.5]);
    marker.hide();
    expect(flagMesh(scene).isVisible).toBe(false);
  });

  it("uploads nothing while the same cell stays shown or stays hidden", () => {
    const scene = newScene();
    const marker = createRallyMarker(scene);
    const upload = vi.spyOn(flagMesh(scene), "thinInstanceBufferUpdated");
    marker.hide();
    marker.show(3, 4);
    expect(upload).toHaveBeenCalledTimes(1);
    marker.show(3, 4);
    marker.show(3, 4);
    expect(upload).toHaveBeenCalledTimes(1);
    marker.hide();
    marker.hide();
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("is not pickable and is removed on dispose", () => {
    const scene = newScene();
    const marker = createRallyMarker(scene);
    expect(flagMesh(scene).isPickable).toBe(false);
    marker.dispose();
    expect(scene.getMeshByName("rally-marker")).toBeNull();
  });
});
