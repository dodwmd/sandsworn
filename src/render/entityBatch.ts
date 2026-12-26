import "@babylonjs/core/Meshes/thinInstanceMesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { meshSpec, ownerColor, type MeshKind } from "./meshes";

const MATRIX_STRIDE = 16;
const COLOR_STRIDE = 4;
const INITIAL_CAPACITY = 16;
const TRANSLATION_X = 12;

export interface Placement {
  readonly x: number;
  readonly y: number;
  readonly owner: number;
}

export interface EntityBatch {
  readonly mesh: Mesh;
  capacity: number;
  matrices: Float32Array;
  colors: Float32Array;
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

export function createBatch(scene: Scene, name: string, kind: MeshKind): EntityBatch {
  const mesh = new Mesh(name, scene);
  const spec = meshSpec(kind);
  const data = new VertexData();
  data.positions = spec.positions;
  data.normals = spec.normals;
  data.indices = spec.indices;
  data.applyToMesh(mesh, true);
  mesh.alwaysSelectAsActiveMesh = true;
  const batch: EntityBatch = {
    mesh,
    capacity: 0,
    matrices: new Float32Array(0),
    colors: new Float32Array(0),
  };
  allocate(batch, INITIAL_CAPACITY);
  return batch;
}

function grow(batch: EntityBatch, needed: number): void {
  if (needed <= batch.capacity) return;
  allocate(batch, Math.max(needed, batch.capacity * 2));
}

function writeInstance(batch: EntityBatch, slot: number, placement: Placement): void {
  const base = slot * MATRIX_STRIDE;
  batch.matrices.fill(0, base, base + MATRIX_STRIDE);
  for (let d = 0; d < 4; d++) batch.matrices[base + d * 5] = 1;
  batch.matrices[base + TRANSLATION_X] = placement.x;
  batch.matrices[base + TRANSLATION_X + 2] = placement.y;
  const [r, g, b] = ownerColor(placement.owner);
  batch.colors.set([r, g, b, 1], slot * COLOR_STRIDE);
}

export function fillBatch(batch: EntityBatch, placements: readonly Placement[]): void {
  grow(batch, placements.length);
  placements.forEach((placement, slot) => {
    writeInstance(batch, slot, placement);
  });
  batch.mesh.thinInstanceCount = placements.length;
  batch.mesh.thinInstanceBufferUpdated("matrix");
  batch.mesh.thinInstanceBufferUpdated(VertexBuffer.ColorInstanceKind);
}
