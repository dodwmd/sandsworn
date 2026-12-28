import { Effect } from "@babylonjs/core/Materials/effect";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { HIDDEN } from "../shared/fogState";
import type { Size } from "../shared/size";
import { fogOverlay } from "./fog";

export interface FogLayer {
  update(vis: Uint8Array): void;
}

const GROUND_Y = 0;
const DEPTH_BIAS = -1;

function overlayGeometry({ width, height }: Size): VertexData {
  const data = new VertexData();
  data.positions = [
    0,
    GROUND_Y,
    0,
    width,
    GROUND_Y,
    0,
    0,
    GROUND_Y,
    height,
    width,
    GROUND_Y,
    height,
  ];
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
  material.zOffset = DEPTH_BIAS;
  mesh.material = material;
}

export function createFogLayer(scene: Scene, size: Size): FogLayer {
  const { width, height } = size;
  const pixels = fogOverlay(new Uint8Array(width * height).fill(HIDDEN), width, height);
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
  };
}
