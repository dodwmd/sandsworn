import type { Vec3 } from "./picking";

export interface Box3 {
  readonly min: Vec3;
  readonly max: Vec3;
}

const AXES = ["x", "y", "z"] as const;

interface Span {
  near: number;
  far: number;
}

interface Slab {
  readonly min: number;
  readonly max: number;
}

function narrow(span: Span, origin: number, direction: number, slab: Slab): boolean {
  if (direction === 0) return origin >= slab.min && origin <= slab.max;
  const a = (slab.min - origin) / direction;
  const b = (slab.max - origin) / direction;
  span.near = Math.max(span.near, Math.min(a, b));
  span.far = Math.min(span.far, Math.max(a, b));
  return span.near <= span.far;
}

export function rayBoxDistance(origin: Vec3, direction: Vec3, box: Box3): number | undefined {
  const span: Span = { near: 0, far: Infinity };
  for (const axis of AXES) {
    const slab = { min: box.min[axis], max: box.max[axis] };
    if (!narrow(span, origin[axis], direction[axis], slab)) return undefined;
  }
  return span.near;
}
