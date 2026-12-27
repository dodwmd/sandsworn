import { Effect } from "@babylonjs/core/Materials/effect";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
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

Effect.ShadersStore.fogOverlayVertexShader = `
attribute vec3 position;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;
Effect.ShadersStore.fogOverlayFragmentShader = `
precision highp float;
varying vec2 vUv;
uniform sampler2D fogTexture;
void main() {
  gl_FragColor = texture2D(fogTexture, vUv);
}`;

function applyOverlayMaterial(mesh: Mesh, texture: RawTexture): void {
  const material = new ShaderMaterial("fog", mesh.getScene(), "fogOverlay", {
    attributes: ["position", "uv"],
    uniforms: ["worldViewProjection"],
    samplers: ["fogTexture"],
    needAlphaBlending: true,
  });
  texture.hasAlpha = true;
  material.setTexture("fogTexture", texture);
  material.backFaceCulling = false;
  mesh.material = material;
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
  applyOverlayMaterial(mesh, texture);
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
