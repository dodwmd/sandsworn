import { VISIBLE } from "../shared/fogState";
import { UNKNOWN_GLINT } from "../shared/terrainCodes";
import type { Grid } from "../sim/terrain";

export class GlintMemory {
  private known: Int32Array | undefined;

  changes(grid: Grid, vis: Uint8Array): Int32Array<ArrayBuffer> {
    const known = (this.known ??= new Int32Array(grid.glints.length).fill(UNKNOWN_GLINT));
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
