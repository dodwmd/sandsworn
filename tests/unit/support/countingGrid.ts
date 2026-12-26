import { Grid } from "../../../src/sim/terrain";

export class CountingGrid extends Grid {
  reads = 0;

  constructor(
    width: number,
    height: number,
    private readonly budget: number,
  ) {
    super(width, height);
    this.countReadsOf("width", width);
    this.countReadsOf("height", height);
  }

  private countReadsOf(key: "width" | "height", value: number): void {
    Object.defineProperty(this, key, {
      get: (): number => {
        if (++this.reads > this.budget) throw new Error("grid read budget exceeded");
        return value;
      },
    });
  }
}
