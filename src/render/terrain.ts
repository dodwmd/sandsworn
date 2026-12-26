import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { buildTerrainColors, type TerrainGeometry } from "./terrainData";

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
  mesh.hasVertexAlpha = false;
  return mesh;
}

export function updateSlabs(mesh: Mesh, terrain: Uint8Array, slab: Uint8Array): void {
  mesh.updateVerticesData(VertexBuffer.ColorKind, buildTerrainColors(terrain, slab));
}
