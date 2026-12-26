import { INFANTRY_LIMBS, VERTICES_PER_BOX, meshSpec, type InfantryLimb } from "./meshes";

export const WALK_FRAME_COUNT = 8;
const WALK_FRAMES_PER_TILE = 8;

const FLOATS_PER_VERTEX = 3;
const SWING_RADIANS = 0.5;

function phaseSign(limb: InfantryLimb): number {
  return limb.role === "leg" ? -limb.side : limb.side;
}

function swingVertex(
  frame: Float32Array,
  vertex: number,
  pivotHeight: number,
  angle: number,
): void {
  const yIndex = vertex * FLOATS_PER_VERTEX + 1;
  const zIndex = yIndex + 1;
  const dy = (frame[yIndex] ?? 0) - pivotHeight;
  const z = frame[zIndex] ?? 0;
  frame[yIndex] = pivotHeight + dy * Math.cos(angle) - z * Math.sin(angle);
  frame[zIndex] = dy * Math.sin(angle) + z * Math.cos(angle);
}

function poseFrame(base: Float32Array, phase: number): Float32Array {
  const frame = Float32Array.from(base);
  const swing = Math.sin(phase) * SWING_RADIANS;
  for (const limb of INFANTRY_LIMBS) {
    for (let v = 0; v < VERTICES_PER_BOX; v++) {
      swingVertex(frame, limb.firstVertex + v, limb.pivotHeight, swing * phaseSign(limb));
    }
  }
  return frame;
}

export function bakeWalkCycle(frames: number): Float32Array[] {
  if (frames < 2) throw new RangeError("a walk cycle needs at least two frames");
  const base = meshSpec("infantry").positions;
  return Array.from({ length: frames }, (_, i) => poseFrame(base, (2 * Math.PI * i) / frames));
}

export function frameAt(
  tick: number,
  tilesPerTick: number,
  frameCount: number = WALK_FRAME_COUNT,
): number {
  const frames = Math.max(0, tick * tilesPerTick * WALK_FRAMES_PER_TILE);
  return Math.floor(frames) % frameCount;
}
