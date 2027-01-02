import type { Dispose } from "./dom";
import { stillThere, type UnitChanges } from "./unitChangeSet";

const sameIds = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index]);

export class SelectionStore {
  private unitIds: readonly number[] = [];
  private structureId: number | undefined;
  private readonly listeners = new Set<() => void>();

  get units(): readonly number[] {
    return this.unitIds;
  }

  get structure(): number | undefined {
    return this.structureId;
  }

  set(ids: readonly number[]): void {
    this.replace(ids, undefined);
  }

  setStructure(id: number): void {
    this.replace([], id);
  }

  observe({ present, structures, died }: UnitChanges): void {
    const held = this.structureId;
    const structure = held === undefined ? [] : stillThere([held], structures, died);
    this.replace(stillThere(this.unitIds, present, died), structure[0]);
  }

  subscribe(listener: () => void): Dispose {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private replace(ids: readonly number[], structure: number | undefined): void {
    if (sameIds(this.unitIds, ids) && this.structureId === structure) return;
    this.unitIds = ids;
    this.structureId = structure;
    for (const listener of this.listeners) listener();
  }
}
