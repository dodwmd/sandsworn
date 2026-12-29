import { LAST_BUILT_KEY } from "./bindings";
import { createControlGroups } from "./controlGroups";
import type { Dispose } from "./dom";
import { bindGroupKeys } from "./groupKeys";
import { bindHotkeys } from "./hotkeys";

export interface SelectionAids {
  sameType(id: number): readonly number[];
  lastBuilt(): number | undefined;
  focus(ids: readonly number[]): void;
}

export interface SelectionAccess {
  current(): readonly number[];
  alive(ids: readonly number[]): number[];
  replace(ids: readonly number[]): void;
}

export interface BoundAids {
  retain(ownUnitIds: readonly number[]): void;
  dispose: Dispose;
}

export function bindSelectionAids(
  aids: SelectionAids,
  selection: SelectionAccess,
  target: Window,
): BoundAids {
  const groups = createControlGroups();
  const pick = (ids: readonly number[], centre: boolean): void => {
    const living = selection.alive(ids);
    if (living.length === 0) return;
    selection.replace(living);
    if (centre) aids.focus(living);
  };
  const stopGroups = bindGroupKeys(target, {
    assign: (slot) => {
      groups.assign(slot, selection.current());
    },
    recall: (slot, doubleTap) => {
      pick(groups.recall(slot), doubleTap);
    },
  });
  const lastBuilt = (): void => {
    const id = aids.lastBuilt();
    if (id !== undefined) pick([id], true);
  };
  const stopKeys = bindHotkeys(target, new Map([[LAST_BUILT_KEY, lastBuilt]]));
  return {
    retain: (ids) => {
      groups.retain(ids);
    },
    dispose() {
      stopGroups();
      stopKeys();
    },
  };
}
