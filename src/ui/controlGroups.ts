const GROUP_SLOT_COUNT = 9;

export interface ControlGroups {
  assign(slot: number, ids: readonly number[]): void;
  recall(slot: number): readonly number[];
  retain(present: readonly number[]): void;
}

const isSlot = (slot: number): boolean =>
  Number.isInteger(slot) && slot >= 1 && slot <= GROUP_SLOT_COUNT;

const sortedCopy = (ids: readonly number[]): number[] => [...ids].sort((a, b) => a - b);

export function createControlGroups(): ControlGroups {
  const groups = new Map<number, readonly number[]>();
  return {
    assign(slot, ids) {
      if (isSlot(slot) && ids.length > 0) groups.set(slot, sortedCopy(ids));
    },
    recall: (slot) => groups.get(slot) ?? [],
    retain(present) {
      const kept = new Set(present);
      for (const [slot, ids] of groups)
        groups.set(
          slot,
          ids.filter((id) => kept.has(id)),
        );
    },
  };
}
