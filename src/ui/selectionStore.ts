import type { Dispose } from "./dom";

const sameIds = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index]);

export class SelectionStore {
  private ids: readonly number[] = [];
  private readonly listeners = new Set<() => void>();

  get current(): readonly number[] {
    return this.ids;
  }

  set(ids: readonly number[]): void {
    if (sameIds(this.ids, ids)) return;
    this.ids = ids;
    for (const listener of this.listeners) listener();
  }

  subscribe(listener: () => void): Dispose {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
