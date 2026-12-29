export interface TileBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export function anyTileIn(box: TileBox, test: (x: number, y: number) => boolean): boolean {
  for (let dy = 0; dy < box.h; dy++) {
    for (let dx = 0; dx < box.w; dx++) {
      if (test(box.x + dx, box.y + dy)) return true;
    }
  }
  return false;
}
