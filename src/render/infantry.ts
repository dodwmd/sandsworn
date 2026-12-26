import { INFANTRY_LIMBS, VERTICES_PER_BOX, meshSpec, type InfantryLimb } from "./meshes";

export const WALK_FRAME_COUNT = 8;
const WALK_FRAMES_PER_TILE = 8;

const FLOATS_PER_VERTEX = 3;
const SWING_RADIANS = 0.5;

function phaseSign(limb: InfantryLimb): number {
  return limb.role === "leg" ? -limb.side : limb.side;
}

function swingVertices(vertices: Float32Array, pivotHeight: number, angle: number): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let y = 0;
  for (const [i, value] of vertices.entries()) {
    const component = i % FLOATS_PER_VERTEX;
    if (component === 1) y = value;
    if (component !== 2) continue;
    const dy = y - pivotHeight;
    vertices[i - 1] = pivotHeight + dy * cos - value * sin;
    vertices[i] = dy * sin + value * cos;
  }
}

function poseFrame(base: Float32Array, phase: number, pivotOrigin: boolean): Float32Array {
  const frame = Float32Array.from(base);
  const swing = Math.sin(phase) * SWING_RADIANS;
  for (const limb of INFANTRY_LIMBS) {
    const pivot = pivotOrigin ? 0 : limb.pivotHeight;
    const start = limb.firstVertex * FLOATS_PER_VERTEX;
    const limbVertices = frame.subarray(start, start + VERTICES_PER_BOX * FLOATS_PER_VERTEX);
    swingVertices(limbVertices, pivot, swing * phaseSign(limb));
  }
  return frame;
}

function bakeAttribute(frames: number, base: Float32Array, pivotOrigin: boolean): Float32Array[] {
  if (!Number.isInteger(frames) || frames < 2) {
    throw new RangeError("a walk cycle needs at least two frames");
  }
  return Array.from({ length: frames }, (_, i) =>
    poseFrame(base, (2 * Math.PI * i) / frames, pivotOrigin),
  );
}

export function bakeWalkCycle(frames: number): Float32Array[] {
  return bakeAttribute(frames, meshSpec("infantry").positions, false);
}

export function bakeWalkNormals(frames: number): Float32Array[] {
  return bakeAttribute(frames, meshSpec("infantry").normals, true);
}

export function frameAt(
  tick: number,
  tilesPerTick: number,
  frameCount: number = WALK_FRAME_COUNT,
): number {
  if (!Number.isInteger(frameCount) || frameCount <= 0) {
    throw new RangeError("frameCount must be a positive integer");
  }
  const frames = Math.max(0, tick * tilesPerTick * WALK_FRAMES_PER_TILE);
  return Math.floor(frames) % frameCount;
}
