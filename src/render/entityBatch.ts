import "@babylonjs/core/Meshes/thinInstanceMesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { EntityShape } from "./entityShape";
import { meshSpec, ownerColor } from "./meshes";

const MATRIX_STRIDE = 16;
const COLOR_STRIDE = 4;
export const INITIAL_CAPACITY = 16;
const TRANSLATION_X = 12;

export interface EntityBatch {
  readonly mesh: Mesh;
  capacity: number;
  matrices: Float32Array;
  colors: Float32Array;
  appliedFrame: number;
}

function attachBuffers(batch: EntityBatch): void {
  batch.mesh.thinInstanceSetBuffer("matrix", batch.matrices, MATRIX_STRIDE, false);
  batch.mesh.thinInstanceSetBuffer(
    VertexBuffer.ColorInstanceKind,
    batch.colors,
    COLOR_STRIDE,
    false,
  );
}

function allocate(batch: EntityBatch, capacity: number): void {
  batch.capacity = capacity;
  batch.matrices = new Float32Array(capacity * MATRIX_STRIDE);
  batch.colors = new Float32Array(capacity * COLOR_STRIDE);
  attachBuffers(batch);
}

export function createBatch(scene: Scene, name: string, shape: EntityShape): EntityBatch {
  const mesh = new Mesh(name, scene);
  const spec = meshSpec(shape.mesh, shape.footprint);
  const data = new VertexData();
  data.positions = spec.positions;
  data.normals = spec.normals;
  data.indices = spec.indices;
  data.applyToMesh(mesh, true);
  const batch: EntityBatch = {
    mesh,
    capacity: 0,
    matrices: new Float32Array(0),
    colors: new Float32Array(0),
    appliedFrame: -1,
  };
  allocate(batch, INITIAL_CAPACITY);
  return batch;
}

export function reserve(batch: EntityBatch, needed: number): void {
  if (needed <= batch.capacity) return;
  allocate(batch, Math.max(needed, batch.capacity * 2));
}

export function placeInstance(batch: EntityBatch, slot: number, x: number, y: number): void {
  const base = slot * MATRIX_STRIDE;
  for (let d = 0; d < 4; d++) batch.matrices[base + d * 5] = 1;
  batch.matrices[base + TRANSLATION_X] = x;
  batch.matrices[base + TRANSLATION_X + 2] = y;
}

export function tintInstance(batch: EntityBatch, slot: number, owner: number): void {
  const [r, g, b] = ownerColor(owner);
  const offset = slot * COLOR_STRIDE;
  batch.colors[offset] = r;
  batch.colors[offset + 1] = g;
  batch.colors[offset + 2] = b;
  batch.colors[offset + 3] = 1;
}

/** An empty thin-instanced mesh would still draw once at the origin, so it is hidden. */
export function commitBatch(batch: EntityBatch, count: number): void {
  batch.mesh.thinInstanceCount = count;
  batch.mesh.isVisible = count > 0;
  batch.mesh.thinInstanceBufferUpdated("matrix");
  batch.mesh.thinInstanceBufferUpdated(VertexBuffer.ColorInstanceKind);
  if (count > 0) batch.mesh.thinInstanceRefreshBoundingInfo();
}
