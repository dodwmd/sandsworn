import type { World } from "../sim/world";

export interface RallyColumns {
  readonly rallyX: Int16Array<ArrayBuffer>;
  readonly rallyY: Int16Array<ArrayBuffer>;
}

export function rallyColumns(
  world: World,
  rows: readonly number[],
  isOwn: (row: number) => boolean,
): RallyColumns {
  const rallyX = new Int16Array(rows.length);
  const rallyY = new Int16Array(rows.length);
  rows.forEach((row, index) => {
    const point = isOwn(row) ? world.production.rally.get(row) : undefined;
    if (point?.gen !== world.store.gen[row]) return;
    rallyX[index] = point.x + 1;
    rallyY[index] = point.y + 1;
  });
  return { rallyX, rallyY };
}
