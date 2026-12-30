import type { Dispose } from "./dom";

const sameIds = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index]);

export class SelectionStore {
  private ids: readonly number[] = [];
  private structure = false;
  private readonly listeners = new Set<() => void>();

  get current(): readonly number[] {
    return this.ids;
  }

  get isStructure(): boolean {
    return this.structure;
  }

  set(ids: readonly number[]): void {
    this.replace(ids, false);
  }

  setStructure(id: number): void {
    this.replace([id], true);
  }

  retain(keep: (ids: readonly number[]) => readonly number[]): void {
    const kept = keep(this.ids);
    this.replace(kept, this.structure && kept.length > 0);
  }

  subscribe(listener: () => void): Dispose {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private replace(ids: readonly number[], structure: boolean): void {
    if (sameIds(this.ids, ids) && this.structure === structure) return;
    this.ids = ids;
    this.structure = structure;
    for (const listener of this.listeners) listener();
  }
}
