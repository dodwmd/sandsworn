import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFogLayer } from "../../src/render/fogLayer";
import { EXPLORED_ALPHA, HIDDEN_ALPHA, VISIBLE_ALPHA } from "../../src/render/fog";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";

const engines: NullEngine[] = [];

function newScene(): Scene {
  const engine = new NullEngine();
  engines.push(engine);
  return new Scene(engine);
}

afterEach(() => {
  vi.restoreAllMocks();
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

describe("fog layer", () => {
  it("covers the whole map with one mesh above the terrain", () => {
    const scene = newScene();
    createFogLayer(scene, { width: 6, height: 4 });
    const box = scene.getMeshByName("fog")?.getBoundingInfo().boundingBox;
    expect(box?.minimum.x).toBe(0);
    expect(box?.maximum.x).toBe(6);
    expect(box?.minimum.z).toBe(0);
    expect(box?.maximum.z).toBe(4);
    expect(box?.minimum.y).toBeGreaterThan(0);
  });

  it("uploads one alpha per cell from the vis grid", () => {
    const update = vi.spyOn(RawTexture.prototype, "update");
    const layer = createFogLayer(newScene(), { width: 3, height: 1 });
    layer.update(Uint8Array.from([HIDDEN, EXPLORED, VISIBLE]));
    const uploaded = update.mock.calls.at(-1)?.[0] as Uint8ClampedArray;
    expect(Array.from(uploaded).filter((_, i) => i % 4 === 3)).toEqual([
      HIDDEN_ALPHA,
      EXPLORED_ALPHA,
      VISIBLE_ALPHA,
    ]);
  });

  it("rejects a vis grid of the wrong size", () => {
    const layer = createFogLayer(newScene(), { width: 3, height: 1 });
    expect(() => {
      layer.update(new Uint8Array(2));
    }).toThrow(RangeError);
  });

  it("is not pickable so clicks reach the terrain and units", () => {
    const scene = newScene();
    createFogLayer(scene, { width: 2, height: 2 });
    expect(scene.getMeshByName("fog")?.isPickable).toBe(false);
  });

  it("is disposed with its scene", () => {
    const scene = newScene();
    createFogLayer(scene, { width: 2, height: 2 });
    scene.dispose();
    expect(scene.getMeshByName("fog")).toBeNull();
  });
});
