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

export interface TiledMap {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly string[];
}

export function tileAt(map: TiledMap, point: Point): string {
  return map.tiles[point.y * map.width + point.x];
}
