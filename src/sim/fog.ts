import { EXPLORED, HIDDEN, VISIBLE, type FogState } from "../shared/fogState";

export { EXPLORED, HIDDEN, VISIBLE, type FogState };

export interface Viewer {
  x: number;
  y: number;
  radius: number;
}

export class Fog {
  private readonly grids: Uint8Array[];

  constructor(
    private readonly width: number,
    private readonly height: number,
    playerCount: number,
  ) {
    this.grids = Array.from({ length: playerCount }, () => new Uint8Array(width * height));
  }

  update(player: number, viewers: readonly Viewer[]): void {
    const cells = this.cells(player);
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === VISIBLE) cells[i] = EXPLORED;
    }
    for (const viewer of viewers) this.reveal(cells, viewer);
  }

  snapshotGrid(player: number): Uint8Array {
    return this.cells(player).slice();
  }

  private cells(player: number): Uint8Array {
    if (player < 0 || player >= this.grids.length) {
      throw new RangeError(`unknown player ${String(player)}`);
    }
    return this.grids[player];
  }

  stateAt(player: number, x: number, y: number): FogState {
    const cells = this.cells(player);
    if (!this.inBounds(x, y)) return HIDDEN;
    return cells[y * this.width + x] as FogState;
  }

  isVisible(player: number, x: number, y: number): boolean {
    return this.stateAt(player, x, y) === VISIBLE;
  }

  private inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  private reveal(cells: Uint8Array, { x, y, radius }: Viewer): void {
    const radiusSquared = radius * radius;
    const yEnd = Math.min(this.height - 1, y + radius);
    const xEnd = Math.min(this.width - 1, x + radius);
    for (let cy = Math.max(0, y - radius); cy <= yEnd; cy++) {
      for (let cx = Math.max(0, x - radius); cx <= xEnd; cx++) {
        const dx = cx - x;
        const dy = cy - y;
        if (dx * dx + dy * dy <= radiusSquared) cells[cy * this.width + cx] = VISIBLE;
      }
    }
  }
}
