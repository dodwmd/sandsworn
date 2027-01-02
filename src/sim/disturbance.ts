export interface DisturbanceSettings {
  readonly ticks: number;
  readonly range: number;
  readonly cellSize: number;
}

export interface MarkedCell {
  readonly x: number;
  readonly y: number;
  readonly remaining: number;
}

const DISABLED: DisturbanceSettings = { ticks: 0, range: 0, cellSize: 1 };

export class Disturbance {
  readonly cells: Int32Array;
  readonly columns: number;

  private pending: number[] = [];

  constructor(
    private readonly width: number,
    height: number,
    readonly settings: DisturbanceSettings = DISABLED,
  ) {
    this.columns = Math.ceil(width / settings.cellSize);
    this.cells = new Int32Array(this.columns * Math.ceil(height / settings.cellSize));
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  note(x: number, y: number): void {
    if (this.settings.ticks === 0) return;
    const { cellSize } = this.settings;
    this.pending.push(Math.floor(y / cellSize) * this.columns + Math.floor(x / cellSize));
  }

  settle(): void {
    for (let i = 0; i < this.cells.length; i++) {
      this.cells[i] = Math.max(0, this.cells[i] - 1);
    }
    for (const cell of this.pending) this.cells[cell] = this.settings.ticks;
    this.pending = [];
  }

  marked(): MarkedCell[] {
    const found: MarkedCell[] = [];
    this.cells.forEach((remaining, cell) => {
      if (remaining > 0) {
        found.push({ x: cell % this.columns, y: Math.floor(cell / this.columns), remaining });
      }
    });
    return found;
  }
}
