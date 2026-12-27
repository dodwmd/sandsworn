import { Color3 } from "@babylonjs/core/Maths/math.color";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { fogOverlay } from "./fog";

export interface FogLayer {
  update(vis: Uint8Array): void;
  dispose(): void;
}

interface MapSize {
  readonly width: number;
  readonly height: number;
}

const OVERLAY_HEIGHT = 0.05;
const CHANNELS = 4;

function overlayGeometry({ width, height }: MapSize): VertexData {
  const lift = OVERLAY_HEIGHT;
  const data = new VertexData();
  data.positions = [0, lift, 0, width, lift, 0, 0, lift, height, width, lift, height];
  data.uvs = [0, 0, 1, 0, 0, 1, 1, 1];
  data.indices = [0, 2, 1, 1, 2, 3];
  data.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  return data;
}

function overlayMaterial(scene: Scene, texture: RawTexture): StandardMaterial {
  const material = new StandardMaterial("fog", scene);
  texture.hasAlpha = true;
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.disableLighting = true;
  material.emissiveColor = Color3.Black();
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  return material;
}

export function createFogLayer(scene: Scene, size: MapSize): FogLayer {
  const { width, height } = size;
  const pixels = new Uint8ClampedArray(width * height * CHANNELS);
  const texture = RawTexture.CreateRGBATexture(
    pixels,
    width,
    height,
    scene,
    false,
    false,
    Texture.NEAREST_SAMPLINGMODE,
  );
  const mesh = new Mesh("fog", scene);
  overlayGeometry(size).applyToMesh(mesh);
  mesh.material = overlayMaterial(scene, texture);
  mesh.isPickable = false;
  return {
    update(vis) {
      texture.update(fogOverlay(vis, width, height, pixels));
    },
    dispose() {
      mesh.material?.dispose();
      texture.dispose();
      mesh.dispose();
    },
  };
}
