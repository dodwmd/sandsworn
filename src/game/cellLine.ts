export interface GridCell {
  readonly x: number;
  readonly y: number;
}

function stepsAlongX(done: GridCell, span: GridCell): boolean {
  return (0.5 + done.x) / span.x < (0.5 + done.y) / span.y;
}

export function cellsAlong(from: GridCell, to: GridCell): GridCell[] {
  const span = { x: Math.abs(to.x - from.x), y: Math.abs(to.y - from.y) };
  const sign = { x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) };
  const done = { x: 0, y: 0 };
  const cells: GridCell[] = [];
  while (done.x < span.x || done.y < span.y) {
    if (done.y >= span.y || (done.x < span.x && stepsAlongX(done, span))) done.x++;
    else done.y++;
    cells.push({ x: from.x + sign.x * done.x, y: from.y + sign.y * done.y });
  }
  return cells;
}
