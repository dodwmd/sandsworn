import { GLINT_CODE, ROCK_CODE, SAND_CODE } from "../shared/terrainCodes";

export type Terrain = "sand" | "rock" | "glint";
const NAMES: Terrain[] = ["sand", "rock", "glint"];
const CODE: Record<Terrain, number> = { sand: SAND_CODE, rock: ROCK_CODE, glint: GLINT_CODE };

export class Grid {
  readonly terrains: Uint8Array;
  readonly glints: Int32Array;
  readonly slabs: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    const n = width * height;
    this.terrains = new Uint8Array(n);
    this.glints = new Int32Array(n);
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
    if (t !== "glint") this.glints[this.idx(x, y)] = 0;
  }
  glint(x: number, y: number): number {
    return this.glints[this.idx(x, y)];
  }
  setGlint(x: number, y: number, amount: number): void {
    const i = this.idx(x, y);
    this.glints[i] = amount;
    this.terrains[i] = amount > 0 ? CODE.glint : CODE.sand;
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
    const have = this.glint(x, y);
    const taken = Math.min(have, amount);
    this.setGlint(x, y, have - taken);
    return taken;
  }
}
