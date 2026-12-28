import { Effect } from "@babylonjs/core/Materials/effect";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFogLayer } from "../../src/render/fogLayer";
import { fogOrientation, ORIENTATION_MAP } from "./support/fogOrientation";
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
  it("covers the whole map with one mesh", () => {
    const scene = newScene();
    createFogLayer(scene, { width: 6, height: 4 });
    const box = scene.getMeshByName("fog")?.getBoundingInfo().boundingBox;
    expect(box?.minimum.x).toBe(0);
    expect(box?.maximum.x).toBe(6);
    expect(box?.minimum.z).toBe(0);
    expect(box?.maximum.z).toBe(4);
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

  describe("orientation and visuals on a non-square map", () => {
    const SIZE = ORIENTATION_MAP;

    function fogMesh(): {
      mesh: NonNullable<ReturnType<Scene["getMeshByName"]>>;
      material: ShaderMaterial;
    } {
      const scene = newScene();
      createFogLayer(scene, SIZE);
      const mesh = scene.getMeshByName("fog");
      if (!mesh || !(mesh.material instanceof ShaderMaterial)) throw new Error("no fog mesh");
      return { mesh, material: mesh.material };
    }

    it("puts every corner texel on its own map corner, rows running north to south", () => {
      const orientation = fogOrientation(newScene());
      expect(orientation.invertY).toBe(false);
      expect(orientation.uploadedLength).toBe(SIZE.width * SIZE.height * 4);
      orientation.corners.forEach((corner) => {
        expect(corner.uploadedAlpha).toBe(corner.expectedAlpha);
      });
      expect(new Set(orientation.corners.map((c) => c.expectedAlpha)).size).toBe(3);
    });

    it("spans exactly the map at ground level", () => {
      const box = fogMesh().mesh.getBoundingInfo().boundingBox;
      expect([box.minimum.x, box.minimum.y, box.minimum.z]).toEqual([0, 0, 0]);
      expect([box.maximum.x, box.maximum.y, box.maximum.z]).toEqual([SIZE.width, 0, SIZE.height]);
    });

    it("wins the depth test against the terrain it lies on", () => {
      expect(fogMesh().material.zOffset).toBeLessThan(0);
    });

    it("has one texel per map cell, nearest sampled, no mipmaps, with alpha", () => {
      const [texture] = fogMesh().material.getActiveTextures();
      expect(texture.getSize()).toEqual({ width: SIZE.width, height: SIZE.height });
      expect(texture.samplingMode).toBe(Texture.NEAREST_SAMPLINGMODE);
      expect(texture.noMipmap).toBe(true);
      expect(texture.hasAlpha).toBe(true);
    });

    it("starts fully hidden before the first snapshot", () => {
      const create = vi.spyOn(RawTexture, "CreateRGBATexture");
      createFogLayer(newScene(), SIZE);
      const initial = create.mock.calls[0]?.[0] as Uint8ClampedArray;
      expect(Array.from(initial).filter((_, i) => i % 4 === 3)).toEqual(
        new Array<number>(SIZE.width * SIZE.height).fill(HIDDEN_ALPHA),
      );
    });

    it("blends, draws both faces and has the fog texture bound", () => {
      const { material } = fogMesh();
      expect(material.needAlphaBlending()).toBe(true);
      expect(material.backFaceCulling).toBe(false);
      expect(material.getActiveTextures()).toHaveLength(1);
    });

    it("outputs the sampled texel unchanged", () => {
      expect(Effect.ShadersStore.fogOverlayFragmentShader).toContain(
        "gl_FragColor = texture2D(fogTexture, vUv);",
      );
    });
  });
});
