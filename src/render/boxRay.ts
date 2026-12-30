import type { Vec3 } from "./picking";

export interface Ray {
  readonly origin: Vec3;
  readonly direction: Vec3;
}

export interface Box {
  readonly min: Vec3;
  readonly max: Vec3;
}

const AXES = ["x", "y", "z"] as const;
const PARALLEL = 1e-9;

export function rayBoxDistance(origin: Vec3, direction: Vec3, box: Box): number | undefined {
  let near = 0;
  let far = Infinity;
  for (const axis of AXES) {
    const start = origin[axis];
    const step = direction[axis];
    if (Math.abs(step) < PARALLEL) {
      if (start < box.min[axis] || start > box.max[axis]) return undefined;
      continue;
    }
    const first = (box.min[axis] - start) / step;
    const second = (box.max[axis] - start) / step;
    near = Math.max(near, Math.min(first, second));
    far = Math.min(far, Math.max(first, second));
  }
  return near <= far ? near : undefined;
}
