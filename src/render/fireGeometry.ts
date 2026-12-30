import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";

const MUZZLE_HEIGHT = 0.45;
const DISC_SEGMENTS = 12;
const DISC_RADIUS = 0.5;

function finished(positions: number[], indices: number[]): VertexData {
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = positions.map((_, at) => (at % 3 === 1 ? 1 : 0));
  return data;
}

export function tracerGeometry(): VertexData {
  const corners = [
    [0, -0.5],
    [1, -0.5],
    [1, 0.5],
    [0, 0.5],
  ];
  const positions = corners.flatMap(([along, across]) => [along, MUZZLE_HEIGHT, across]);
  return finished(positions, [0, 1, 2, 0, 2, 3]);
}

export function flashGeometry(): VertexData {
  const positions = [0, MUZZLE_HEIGHT, 0];
  const indices: number[] = [];
  for (let step = 0; step < DISC_SEGMENTS; step++) {
    const angle = (step / DISC_SEGMENTS) * Math.PI * 2;
    positions.push(Math.cos(angle) * DISC_RADIUS, MUZZLE_HEIGHT, Math.sin(angle) * DISC_RADIUS);
    indices.push(0, step + 1, ((step + 1) % DISC_SEGMENTS) + 1);
  }
  return finished(positions, indices);
}
