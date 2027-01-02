import "@babylonjs/core/Meshes/thinInstanceMesh";
import { Effect } from "@babylonjs/core/Materials/effect";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import type { Color4 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";

export interface OverlayBatch {
  readonly mesh: Mesh;
  matrices: Float32Array;
}

const MATRIX_STRIDE = 16;
const SCALE_X = 0;
const SCALE_Y = 5;
const SCALE_Z = 10;
const TRANSLATION_X = 12;
const TRANSLATION_Z = 14;
const HOMOGENEOUS = 15;
const INITIAL_CAPACITY = 16;
const DEPTH_BIAS = -2;

Effect.ShadersStore.overlayVertexShader = `
attribute vec3 position;
attribute vec4 world0;
attribute vec4 world1;
attribute vec4 world2;
attribute vec4 world3;
uniform mat4 viewProjection;
void main() {
  mat4 instanceWorld = mat4(world0, world1, world2, world3);
  gl_Position = viewProjection * instanceWorld * vec4(position, 1.0);
}`;
Effect.ShadersStore.overlayFragmentShader = `
precision highp float;
uniform vec4 tint;
void main() {
  gl_FragColor = tint;
}`;

function applyMaterial(mesh: Mesh, colour: Color4): void {
  const material = new ShaderMaterial(mesh.name, mesh.getScene(), "overlay", {
    attributes: ["position", "world0", "world1", "world2", "world3"],
    uniforms: ["viewProjection", "tint"],
    needAlphaBlending: true,
  });
  material.setColor4("tint", colour);
  material.backFaceCulling = false;
  material.zOffset = DEPTH_BIAS;
  mesh.material = material;
}

export function createOverlayBatch(
  scene: Scene,
  name: string,
  geometry: VertexData,
  colour: Color4,
): OverlayBatch {
  const mesh = new Mesh(name, scene);
  geometry.applyToMesh(mesh);
  applyMaterial(mesh, colour);
  mesh.isPickable = false;
  mesh.isVisible = false;
  const batch = { mesh, matrices: new Float32Array(INITIAL_CAPACITY * MATRIX_STRIDE) };
  mesh.thinInstanceSetBuffer("matrix", batch.matrices, MATRIX_STRIDE, false);
  mesh.thinInstanceCount = 0;
  return batch;
}

export function reserveInstances(batch: OverlayBatch, count: number): void {
  if (count * MATRIX_STRIDE <= batch.matrices.length) return;
  batch.matrices = new Float32Array(count * 2 * MATRIX_STRIDE);
  batch.mesh.thinInstanceSetBuffer("matrix", batch.matrices, MATRIX_STRIDE, false);
}

export function writeInstance(batch: OverlayBatch, slot: number, x: number, z: number): void {
  const base = slot * MATRIX_STRIDE;
  batch.matrices[base + SCALE_X] = 1;
  batch.matrices[base + SCALE_Y] = 1;
  batch.matrices[base + SCALE_Z] = 1;
  batch.matrices[base + HOMOGENEOUS] = 1;
  batch.matrices[base + TRANSLATION_X] = x;
  batch.matrices[base + TRANSLATION_Z] = z;
}

export function scaleInstance(batch: OverlayBatch, slot: number, scale: number): void {
  const base = slot * MATRIX_STRIDE;
  batch.matrices[base + SCALE_X] = scale;
  batch.matrices[base + SCALE_Z] = scale;
}

export interface Strip {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

export function writeStrip(batch: OverlayBatch, slot: number, strip: Strip, width: number): void {
  const base = slot * MATRIX_STRIDE;
  const dx = strip.toX - strip.fromX;
  const dz = strip.toZ - strip.fromZ;
  const length = Math.hypot(dx, dz) || 1;
  const m = batch.matrices;
  m.fill(0, base, base + MATRIX_STRIDE);
  m[base + SCALE_X] = dx;
  m[base + SCALE_X + 2] = dz;
  m[base + SCALE_Y] = 1;
  m[base + 8] = (-dz / length) * width;
  m[base + SCALE_Z] = (dx / length) * width;
  m[base + TRANSLATION_X] = strip.fromX;
  m[base + TRANSLATION_Z] = strip.fromZ;
  m[base + HOMOGENEOUS] = 1;
}

export function isInstanceAt(batch: OverlayBatch, slot: number, x: number, z: number): boolean {
  const base = slot * MATRIX_STRIDE;
  return (
    batch.matrices[base + HOMOGENEOUS] === 1 &&
    batch.matrices[base + TRANSLATION_X] === Math.fround(x) &&
    batch.matrices[base + TRANSLATION_Z] === Math.fround(z)
  );
}

export function publishInstances(batch: OverlayBatch, count: number, refreshBounds = true): void {
  batch.mesh.thinInstanceCount = count;
  batch.mesh.isVisible = count > 0;
  batch.mesh.thinInstanceBufferUpdated("matrix");
  if (count > 0 && refreshBounds) batch.mesh.thinInstanceRefreshBoundingInfo();
}

export function disposeOverlayBatch(batch: OverlayBatch): void {
  batch.mesh.material?.dispose();
  batch.mesh.dispose();
}
