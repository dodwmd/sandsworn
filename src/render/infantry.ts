import { VERTICES_PER_BOX, meshSpec } from "./meshes";

export const WALK_FRAME_COUNT = 8;

const FLOATS_PER_VERTEX = 3;
const SPEED_DIVISOR = 4;
const SWING_RADIANS = 0.5;
const LEG_PIVOT_HEIGHT = 0.4;
const ARM_PIVOT_HEIGHT = 0.78;

interface Limb {
  readonly firstVertex: number;
  readonly pivotHeight: number;
  readonly phaseSign: number;
}

const LIMBS: readonly Limb[] = [
  { firstVertex: 0, pivotHeight: LEG_PIVOT_HEIGHT, phaseSign: 1 },
  { firstVertex: VERTICES_PER_BOX, pivotHeight: LEG_PIVOT_HEIGHT, phaseSign: -1 },
  { firstVertex: 2 * VERTICES_PER_BOX, pivotHeight: ARM_PIVOT_HEIGHT, phaseSign: -1 },
  { firstVertex: 3 * VERTICES_PER_BOX, pivotHeight: ARM_PIVOT_HEIGHT, phaseSign: 1 },
];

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
  for (const limb of LIMBS) {
    for (let v = 0; v < VERTICES_PER_BOX; v++) {
      swingVertex(frame, limb.firstVertex + v, limb.pivotHeight, swing * limb.phaseSign);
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
  speed: number,
  frameCount: number = WALK_FRAME_COUNT,
): number {
  return Math.floor((tick * speed) / SPEED_DIVISOR) % frameCount;
}
