import { Effect } from "@babylonjs/core/Materials/effect";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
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

  describe("visual properties", () => {
    const SIZE = { width: 6, height: 4 };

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

    function corners(): { position: number[]; uv: number[] }[] {
      const { mesh } = fogMesh();
      const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
      const uvs = Array.from(mesh.getVerticesData(VertexBuffer.UVKind) ?? []);
      return [0, 1, 2, 3].map((i) => ({
        position: positions.slice(i * 3, i * 3 + 3),
        uv: uvs.slice(i * 2, i * 2 + 2),
      }));
    }

    it("maps world (0,0) to uv (0,0) and world (w,h) to uv (1,1) at ground level", () => {
      const found = corners();
      const at = (x: number, z: number): number[] | undefined =>
        found.find((c) => c.position[0] === x && c.position[2] === z)?.uv;
      expect(at(0, 0)).toEqual([0, 0]);
      expect(at(SIZE.width, 0)).toEqual([1, 0]);
      expect(at(0, SIZE.height)).toEqual([0, 1]);
      expect(at(SIZE.width, SIZE.height)).toEqual([1, 1]);
      expect(found.every((c) => c.position[1] === 0)).toBe(true);
    });

    it("wins the depth test against the terrain it lies on", () => {
      expect(fogMesh().material.zOffset).toBeLessThan(0);
    });

    it("has one texel per map cell, nearest sampled, with alpha", () => {
      const texture = fogMesh().material.getActiveTextures()[0];
      expect(texture?.getSize()).toEqual({ width: SIZE.width, height: SIZE.height });
      expect(texture?.samplingMode).toBe(Texture.NEAREST_SAMPLINGMODE);
      expect(texture?.hasAlpha).toBe(true);
    });

    it("blends, draws both faces and binds the fog texture", () => {
      const { material } = fogMesh();
      expect(material.needAlphaBlending()).toBe(true);
      expect(material.backFaceCulling).toBe(false);
      expect(material.getTexture("fogTexture")).toBe(material.getActiveTextures()[0]);
    });

    it("outputs the sampled texel unchanged", () => {
      expect(Effect.ShadersStore.fogOverlayFragmentShader).toContain(
        "gl_FragColor = texture2D(fogTexture, vUv);",
      );
    });
  });
});
