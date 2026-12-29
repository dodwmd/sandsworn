import "@babylonjs/core/Meshes/thinInstanceMesh";
import { Effect } from "@babylonjs/core/Materials/effect";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { GhostCell } from "./ghost";

export interface GhostLayer {
  show(cells: readonly GhostCell[]): void;
  hide(): void;
  dispose(): void;
}

const MATRIX_STRIDE = 16;
const TRANSLATION_X = 12;
const TRANSLATION_Z = 14;
const INITIAL_CAPACITY = 16;
const LIFT = 0.04;
const ALPHA = 0.5;
const DEPTH_BIAS = -2;
const OVERLAY_GROUP = 1;
const VALID_COLOUR = new Color4(0.2, 0.9, 0.3, ALPHA);
const INVALID_COLOUR = new Color4(0.95, 0.2, 0.2, ALPHA);

interface CellBatch {
  readonly mesh: Mesh;
  matrices: Float32Array;
}

function quadGeometry(): VertexData {
  const data = new VertexData();
  data.positions = [0, LIFT, 0, 1, LIFT, 0, 0, LIFT, 1, 1, LIFT, 1];
  data.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  data.indices = [0, 2, 1, 1, 2, 3];
  return data;
}

Effect.ShadersStore.ghostVertexShader = `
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
Effect.ShadersStore.ghostFragmentShader = `
precision highp float;
uniform vec4 tint;
void main() {
  gl_FragColor = tint;
}`;

function applyMaterial(mesh: Mesh, colour: Color4): void {
  const material = new ShaderMaterial(mesh.name, mesh.getScene(), "ghost", {
    attributes: ["position", "world0", "world1", "world2", "world3"],
    uniforms: ["viewProjection", "tint"],
    needAlphaBlending: true,
  });
  material.setColor4("tint", colour);
  material.backFaceCulling = false;
  material.zOffset = DEPTH_BIAS;
  mesh.material = material;
}

function createBatch(scene: Scene, name: string, colour: Color4): CellBatch {
  const mesh = new Mesh(name, scene);
  quadGeometry().applyToMesh(mesh);
  applyMaterial(mesh, colour);
  mesh.isPickable = false;
  mesh.renderingGroupId = OVERLAY_GROUP;
  mesh.isVisible = false;
  const batch = { mesh, matrices: new Float32Array(INITIAL_CAPACITY * MATRIX_STRIDE) };
  mesh.thinInstanceSetBuffer("matrix", batch.matrices, MATRIX_STRIDE, false);
  return batch;
}

function writeCells(batch: CellBatch, cells: readonly GhostCell[]): void {
  if (cells.length * MATRIX_STRIDE > batch.matrices.length) {
    batch.matrices = new Float32Array(cells.length * 2 * MATRIX_STRIDE);
    batch.mesh.thinInstanceSetBuffer("matrix", batch.matrices, MATRIX_STRIDE, false);
  }
  cells.forEach((cell, slot) => {
    const base = slot * MATRIX_STRIDE;
    for (let d = 0; d < 4; d++) batch.matrices[base + d * 5] = 1;
    batch.matrices[base + TRANSLATION_X] = cell.x;
    batch.matrices[base + TRANSLATION_Z] = cell.y;
  });
  batch.mesh.thinInstanceCount = cells.length;
  batch.mesh.isVisible = cells.length > 0;
  batch.mesh.thinInstanceBufferUpdated("matrix");
  if (cells.length > 0) batch.mesh.thinInstanceRefreshBoundingInfo();
}

function disposeBatch(batch: CellBatch): void {
  batch.mesh.material?.dispose();
  batch.mesh.dispose();
}

export function createGhostLayer(scene: Scene): GhostLayer {
  const valid = createBatch(scene, "ghost-valid", VALID_COLOUR);
  const invalid = createBatch(scene, "ghost-invalid", INVALID_COLOUR);
  const show = (cells: readonly GhostCell[]): void => {
    writeCells(
      valid,
      cells.filter((cell) => cell.valid),
    );
    writeCells(
      invalid,
      cells.filter((cell) => !cell.valid),
    );
  };
  return {
    show,
    hide() {
      show([]);
    },
    dispose() {
      disposeBatch(valid);
      disposeBatch(invalid);
    },
  };
}
