const INLINE_SLOTS = 4;

/** The bodies holding each tile, in the order they entered: four inline, any more in a spill. */
export class HoldList {
  private readonly inline: Int32Array;
  private readonly counts: Uint16Array;
  private readonly spill = new Map<number, number[]>();

  constructor(tiles: number) {
    this.inline = new Int32Array(tiles * INLINE_SLOTS);
    this.counts = new Uint16Array(tiles);
  }

  count(tile: number): number {
    return this.counts[tile];
  }

  last(tile: number, free: number): number {
    const count = this.counts[tile];
    if (count === 0) return free;
    return count > INLINE_SLOTS
      ? (this.spillOf(tile).at(-1) ?? free)
      : this.inline[this.slot(tile, count - 1)];
  }

  list(tile: number): number[] {
    const base = this.slot(tile, 0);
    const live = Math.min(this.counts[tile], INLINE_SLOTS);
    return [...this.inline.subarray(base, base + live), ...(this.spill.get(tile) ?? [])];
  }

  add(tile: number, id: number): void {
    const count = this.counts[tile];
    if (count < INLINE_SLOTS) this.inline[this.slot(tile, count)] = id;
    else this.spillOf(tile).push(id);
    this.counts[tile]++;
  }

  remove(tile: number, id: number): void {
    if (this.removeFromSpill(tile, id) || this.removeFromInline(tile, id)) this.counts[tile]--;
  }

  private removeFromSpill(tile: number, id: number): boolean {
    const spilled = this.spill.get(tile);
    const at = spilled?.lastIndexOf(id) ?? -1;
    if (!spilled || at < 0) return false;
    spilled.splice(at, 1);
    return true;
  }

  private removeFromInline(tile: number, id: number): boolean {
    const live = Math.min(this.counts[tile], INLINE_SLOTS);
    const base = this.slot(tile, 0);
    const held = this.inline.subarray(base, base + live);
    const at = held.lastIndexOf(id);
    if (at < 0) return false;
    held.copyWithin(at, at + 1);
    this.refillFromSpill(tile);
    return true;
  }

  private refillFromSpill(tile: number): void {
    const spilled = this.spill.get(tile);
    const next = spilled?.shift();
    if (!spilled || next === undefined) return;
    this.inline[this.slot(tile, INLINE_SLOTS - 1)] = next;
  }

  private spillOf(tile: number): number[] {
    const existing = this.spill.get(tile);
    if (existing) return existing;
    const created: number[] = [];
    this.spill.set(tile, created);
    return created;
  }

  private slot(tile: number, index: number): number {
    return tile * INLINE_SLOTS + index;
  }
}
