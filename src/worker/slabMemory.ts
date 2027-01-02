import { VISIBLE } from "../shared/fogState";
import type { Grid } from "../sim/terrain";

export class SlabMemory {
  private sent: Uint8Array | undefined;

  newlySeen(grid: Grid, vis: Uint8Array): Int32Array<ArrayBuffer> {
    const sent = (this.sent ??= new Uint8Array(grid.slabs.length));
    const seesAll = vis.length === 0;
    const fresh: number[] = [];
    for (let tile = 0; tile < sent.length; tile++) {
      if (grid.slabs[tile] === 1 && sent[tile] === 0 && (seesAll || vis[tile] === VISIBLE)) {
        sent[tile] = 1;
        fresh.push(tile);
      }
    }
    return Int32Array.from(fresh);
  }
}
