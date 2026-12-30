import { VISIBLE } from "../shared/fogState";
import type { Grid } from "../sim/terrain";

const UNKNOWN = -1;

export class GlintMemory {
  private known: Int32Array | undefined;

  changes(grid: Grid, vis: Uint8Array): Int32Array<ArrayBuffer> {
    const known = (this.known ??= new Int32Array(grid.glints.length).fill(UNKNOWN));
    const seesAll = vis.length === 0;
    const changed: number[] = [];
    for (let tile = 0; tile < known.length; tile++) {
      const amount = grid.glints[tile];
      if ((seesAll || vis[tile] === VISIBLE) && known[tile] !== amount) {
        known[tile] = amount;
        changed.push(tile, amount);
      }
    }
    return Int32Array.from(changed);
  }
}
