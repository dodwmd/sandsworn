import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLegMarkers } from "../../src/render/legMarkers";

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

describe("leg markers", () => {
  it("counts one strip per stop and one ring per ringed stop, and hides when empty", () => {
    const scene = newScene();
    const markers = createLegMarkers(scene);
    markers.begin(3);
    markers.path(0, 0);
    markers.stop(5, 0, true);
    markers.stop(5, 5, false);
    markers.stop(0, 5, true);
    markers.end();
    expect((scene.getMeshByName("leg-markers") as Mesh).thinInstanceCount).toBe(2);
    expect((scene.getMeshByName("leg-strips") as Mesh).thinInstanceCount).toBe(3);
    markers.begin(0);
    markers.end();
    expect(scene.getMeshByName("leg-markers")?.isVisible).toBe(false);
    expect(scene.getMeshByName("leg-strips")?.isVisible).toBe(false);
  });

  it("is never culled and never recomputes bounds while it draws", () => {
    const scene = newScene();
    const markers = createLegMarkers(scene);
    const meshes = ["leg-markers", "leg-strips"].map((name) => scene.getMeshByName(name) as Mesh);
    const bounds = meshes.map((mesh) => vi.spyOn(mesh, "thinInstanceRefreshBoundingInfo"));
    markers.begin(1);
    markers.path(0, 0);
    markers.stop(5, 0, true);
    markers.end();
    expect(meshes.map((mesh) => mesh.alwaysSelectAsActiveMesh)).toEqual([true, true]);
    bounds.forEach((spy) => {
      expect(spy).not.toHaveBeenCalled();
    });
  });

  it("releases both meshes and both materials on dispose", () => {
    const scene = newScene();
    const markers = createLegMarkers(scene);
    expect(scene.materials).toHaveLength(2);
    markers.dispose();
    expect(scene.meshes).toHaveLength(0);
    expect(scene.materials).toHaveLength(0);
  });
});
