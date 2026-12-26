export const VIBRATION_RADIUS = 6;
export const MAX_VIBRATION = 255;

export interface VibrationOptions {
  readonly radius?: number;
  readonly maxVibration?: number;
}

/** A value of 0 means the map is silent; x and y are then 0. */
export interface VibrationPeak {
  readonly x: number;
  readonly y: number;
  readonly value: number;
}

export class Vibration {
  readonly cells: Int32Array;

  private readonly radius: number;
  private readonly maxVibration: number;

  constructor(
    private readonly width: number,
    private readonly height: number,
    options: VibrationOptions = {},
  ) {
    this.radius = options.radius ?? VIBRATION_RADIUS;
    this.maxVibration = options.maxVibration ?? MAX_VIBRATION;
    this.cells = new Int32Array(width * height);
  }

  at(x: number, y: number): number {
    return this.inBounds(x, y) ? (this.cells[y * this.width + x] ?? 0) : 0;
  }

  emit(x: number, y: number, strength: number, onRock = false): void {
    if (onRock || !this.inBounds(x, y)) return;
    for (let dy = -this.radius; dy <= this.radius; dy++) {
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        const distance = Math.abs(dx) + Math.abs(dy);
        if (distance <= this.radius) this.raise(x + dx, y + dy, strength - distance);
      }
    }
  }

  decay(): void {
    for (let i = 0; i < this.cells.length; i++) {
      this.cells[i] = Math.max(0, (this.cells[i] ?? 0) - 1);
    }
  }

  strongest(): VibrationPeak {
    const index = this.peakIndex();
    return {
      x: index % this.width,
      y: Math.floor(index / this.width),
      value: this.cells[index] ?? 0,
    };
  }

  private peakIndex(): number {
    let best = 0;
    let bestIndex = 0;
    for (let i = 0; i < this.cells.length; i++) {
      const value = this.cells[i] ?? 0;
      if (value > best) {
        best = value;
        bestIndex = i;
      }
    }
    return bestIndex;
  }

  private raise(x: number, y: number, amount: number): void {
    if (amount <= 0 || !this.inBounds(x, y)) return;
    const index = y * this.width + x;
    this.cells[index] = Math.min(this.maxVibration, (this.cells[index] ?? 0) + amount);
  }

  private inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }
}
