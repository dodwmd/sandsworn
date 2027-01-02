import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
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
    expect(scene.getMeshByName("leg-markers")?.thinInstanceCount).toBe(2);
    expect(scene.getMeshByName("leg-strips")?.thinInstanceCount).toBe(3);
    markers.begin(0);
    markers.end();
    expect(scene.getMeshByName("leg-markers")?.isVisible).toBe(false);
    expect(scene.getMeshByName("leg-strips")?.isVisible).toBe(false);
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
