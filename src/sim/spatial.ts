import { toInt } from "./fixed";

interface Entry {
  id: number;
  x: number;
  y: number;
}

export class SpatialHash {
  private readonly cols: number;
  private readonly rows: number;
  private readonly cells: Entry[][];
  private entryCount = 0;

  constructor(
    width: number,
    height: number,
    private readonly cellSize: number,
  ) {
    this.cols = Math.ceil(width / cellSize);
    this.rows = Math.ceil(height / cellSize);
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
  }

  get isEmpty(): boolean {
    return this.entryCount === 0;
  }

  clear(): void {
    this.entryCount = 0;
    for (const cell of this.cells) cell.length = 0;
  }

  insert(id: number, x: number, y: number): void {
    this.cellAt(this.column(x), this.row(y)).push({ id, x, y });
    this.entryCount++;
  }

  query(x: number, y: number, radius: number): number[] {
    const ids: number[] = [];
    for (let row = this.row(y - radius); row <= this.row(y + radius); row++) {
      for (let col = this.column(x - radius); col <= this.column(x + radius); col++) {
        ids.push(...this.idsWithin(this.cellAt(col, row), x, y, radius));
      }
    }
    return ids.sort((a, b) => a - b);
  }

  private idsWithin(cell: Entry[], x: number, y: number, radius: number): number[] {
    return cell.filter((e) => (e.x - x) ** 2 + (e.y - y) ** 2 <= radius ** 2).map((e) => e.id);
  }

  private cellAt(col: number, row: number): Entry[] {
    return this.cells[row * this.cols + col] ?? [];
  }

  private column(v: number): number {
    return Math.min(this.cols - 1, Math.max(0, Math.floor(toInt(v) / this.cellSize)));
  }

  private row(v: number): number {
    return Math.min(this.rows - 1, Math.max(0, Math.floor(toInt(v) / this.cellSize)));
  }
}
