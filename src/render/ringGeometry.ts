import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";

const SEGMENTS = 28;
const LIFT = 0.05;
const OUTER_RADIUS = 0.5;
const INNER_RADIUS = 0.42;

export function ringGeometry(): VertexData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let step = 0; step < SEGMENTS; step++) {
    const angle = (step / SEGMENTS) * Math.PI * 2;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    positions.push(cos * OUTER_RADIUS, LIFT, sin * OUTER_RADIUS);
    positions.push(cos * INNER_RADIUS, LIFT, sin * INNER_RADIUS);
    normals.push(0, 1, 0, 0, 1, 0);
    const outer = step * 2;
    const nextOuter = ((step + 1) % SEGMENTS) * 2;
    indices.push(outer, outer + 1, nextOuter, nextOuter, outer + 1, nextOuter + 1);
  }
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.indices = indices;
  return data;
}
