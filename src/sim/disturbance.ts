interface Note {
  readonly cell: number;
  readonly roaming: boolean;
}

export interface DisturbanceSettings {
  readonly ticks: number;
  readonly range: number;
}

export interface MarkedCell {
  readonly x: number;
  readonly y: number;
  readonly remaining: number;
}

export class Disturbance {
  readonly cells: Int32Array;
  settings: DisturbanceSettings = { ticks: 0, range: 0 };

  private notes: Note[] = [];

  constructor(
    private readonly width: number,
    height: number,
  ) {
    this.cells = new Int32Array(width * height);
  }

  note(x: number, y: number, roaming: boolean): void {
    this.notes.push({ cell: y * this.width + x, roaming });
  }

  settle(): void {
    for (let i = 0; i < this.cells.length; i++) {
      this.cells[i] = Math.max(0, this.cells[i] - 1);
    }
    for (const { cell, roaming } of this.notes) {
      const lifetime = roaming ? Math.floor(this.settings.ticks / 2) : this.settings.ticks;
      this.cells[cell] = Math.max(this.cells[cell], lifetime);
    }
    this.notes = [];
  }

  marked(): MarkedCell[] {
    const found: MarkedCell[] = [];
    this.cells.forEach((remaining, cell) => {
      if (remaining > 0) {
        found.push({ x: cell % this.width, y: Math.floor(cell / this.width), remaining });
      }
    });
    return found;
  }
}
