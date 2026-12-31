import type { Cell } from "../render/picking";
import { cellsAlong } from "./cellLine";

export class SlabStroke {
  private anchor: Cell | undefined;
  private started = false;
  private count = 0;

  constructor(pressed: Cell | undefined) {
    this.anchor = pressed;
  }

  get laid(): number {
    return this.count;
  }

  record(): void {
    this.count++;
  }

  reach(cell: Cell | null, visible: boolean): Cell[] {
    if (!cell || !visible) {
      this.anchor = undefined;
      return [];
    }
    const from = this.anchor;
    const first = !this.started;
    this.anchor = cell;
    this.started = true;
    if (!from) return [cell];
    return first ? [from, ...cellsAlong(from, cell)] : cellsAlong(from, cell);
  }
}
