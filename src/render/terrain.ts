import "@babylonjs/core/Materials/standardMaterial";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import {
  fillTerrainColors,
  VERTICES_PER_TILE,
  type GlintShade,
  type TerrainGeometry,
} from "./terrainData";

export function createTerrainMesh(scene: Scene, geometry: TerrainGeometry): Mesh {
  const mesh = new Mesh("terrain", scene);
  const data = new VertexData();
  data.positions = geometry.positions;
  data.indices = geometry.indices;
  data.colors = geometry.colors;
  const normals: number[] = [];
  VertexData.ComputeNormals(geometry.positions, geometry.indices, normals);
  data.normals = normals;
  data.applyToMesh(mesh, true);
  return mesh;
}

export function updateGround(
  mesh: Mesh,
  terrain: Uint8Array,
  slab: Uint8Array,
  shade?: GlintShade,
): void {
  if (terrain.length * VERTICES_PER_TILE !== mesh.getTotalVertices()) {
    throw new RangeError("terrain does not match the mesh tile count");
  }
  const colors = mesh.getVerticesData(VertexBuffer.ColorKind);
  if (!(colors instanceof Float32Array)) throw new Error("terrain mesh has no colour buffer");
  fillTerrainColors(colors, terrain, slab, shade);
  mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
}
