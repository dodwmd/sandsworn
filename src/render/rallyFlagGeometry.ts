import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";

const LIFT = 0.05;
const POLE_HEIGHT = 1.1;
const POLE_HALF_WIDTH = 0.04;
const PENNANT_TOP = 1.1;
const PENNANT_BOTTOM = 0.72;
const PENNANT_LENGTH = 0.5;

type Point = readonly [number, number, number];

function pushQuad(positions: number[], indices: number[], corners: readonly Point[]): void {
  const first = positions.length / 3;
  for (const corner of corners) positions.push(...corner);
  indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
}

function pushTriangle(positions: number[], indices: number[], corners: readonly Point[]): void {
  const first = positions.length / 3;
  for (const corner of corners) positions.push(...corner);
  indices.push(first, first + 1, first + 2);
}

function poleAndPennant(
  positions: number[],
  indices: number[],
  across: (offset: number, height: number) => Point,
): void {
  pushQuad(positions, indices, [
    across(-POLE_HALF_WIDTH, LIFT),
    across(POLE_HALF_WIDTH, LIFT),
    across(POLE_HALF_WIDTH, POLE_HEIGHT),
    across(-POLE_HALF_WIDTH, POLE_HEIGHT),
  ]);
  pushTriangle(positions, indices, [
    across(POLE_HALF_WIDTH, PENNANT_TOP),
    across(POLE_HALF_WIDTH + PENNANT_LENGTH, (PENNANT_TOP + PENNANT_BOTTOM) / 2),
    across(POLE_HALF_WIDTH, PENNANT_BOTTOM),
  ]);
}

export function rallyFlagGeometry(): VertexData {
  const positions: number[] = [];
  const indices: number[] = [];
  poleAndPennant(positions, indices, (offset, height) => [offset, height, 0]);
  poleAndPennant(positions, indices, (offset, height) => [0, height, offset]);
  const data = new VertexData();
  data.positions = positions;
  data.normals = positions.map((_, at) => (at % 3 === 1 ? 1 : 0));
  data.indices = indices;
  return data;
}
