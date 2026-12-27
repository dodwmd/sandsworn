export interface Point {
  x: number;
  y: number;
}

export function isOutside(point: Point, map: { width: number; height: number }): boolean {
  return point.x >= map.width || point.y >= map.height;
}

export function describePoint(point: Point): string {
  return `(${String(point.x)},${String(point.y)})`;
}
