export type Terrain = "sand" | "rock" | "spice";
const NAMES: Terrain[] = ["sand", "rock", "spice"];
const CODE: Record<Terrain, number> = { sand: 0, rock: 1, spice: 2 };

export class Grid {
  readonly terrains: Uint8Array;
  readonly spices: Int32Array;
  readonly slabs: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    const n = width * height;
    this.terrains = new Uint8Array(n);
    this.spices = new Int32Array(n);
    this.slabs = new Uint8Array(n);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }
  idx(x: number, y: number): number {
    return y * this.width + x;
  }
  terrain(x: number, y: number): Terrain {
    return NAMES[this.terrains[this.idx(x, y)]];
  }
  setTerrain(x: number, y: number, t: Terrain): void {
    this.terrains[this.idx(x, y)] = CODE[t];
    if (t !== "spice") this.spices[this.idx(x, y)] = 0;
  }
  spice(x: number, y: number): number {
    return this.spices[this.idx(x, y)];
  }
  setSpice(x: number, y: number, amount: number): void {
    const i = this.idx(x, y);
    this.spices[i] = amount;
    this.terrains[i] = amount > 0 ? CODE.spice : CODE.sand;
  }
  slab(x: number, y: number): boolean {
    return this.slabs[this.idx(x, y)] === 1;
  }
  setSlab(x: number, y: number, v: boolean): void {
    this.slabs[this.idx(x, y)] = v ? 1 : 0;
  }
  isSafe(x: number, y: number): boolean {
    return this.terrain(x, y) === "rock" || this.slab(x, y);
  }
  mine(x: number, y: number, amount: number): number {
    const have = this.spice(x, y);
    const taken = Math.min(have, amount);
    this.setSpice(x, y, have - taken);
    return taken;
  }
}
