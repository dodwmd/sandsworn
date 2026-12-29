import type { UnitChanges } from "./unitChanges";

const GROUP_SLOT_COUNT = 9;

export interface ControlGroups {
  assign(slot: number, ids: readonly number[]): void;
  recall(slot: number): readonly number[];
  prune(changes: UnitChanges): void;
}

const isSlot = (slot: number): boolean =>
  Number.isInteger(slot) && slot >= 1 && slot <= GROUP_SLOT_COUNT;

const sortedCopy = (ids: readonly number[]): number[] => [...ids].sort((a, b) => a - b);

const idsIn = (ids: readonly number[], alive: ReadonlySet<number>): number[] =>
  ids.filter((id) => alive.has(id));

export function createControlGroups(): ControlGroups {
  const groups = new Map<number, readonly number[]>();
  return {
    assign(slot, ids) {
      if (isSlot(slot) && ids.length > 0) groups.set(slot, sortedCopy(ids));
    },
    recall: (slot) => groups.get(slot) ?? [],
    prune({ present, died }) {
      const alive = new Set(present);
      for (const id of died) alive.delete(id);
      for (const [slot, ids] of groups) groups.set(slot, idsIn(ids, alive));
    },
  };
}
