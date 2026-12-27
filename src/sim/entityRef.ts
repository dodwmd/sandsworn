import type { EntityStore } from "./entities";

export interface EntityRef {
  readonly id: number;
  readonly gen: number;
}

export function bindTarget(store: EntityStore, holder: number, target: number): void {
  store.targetId[holder] = target;
  store.targetGen[holder] = store.gen[target];
}

export function targetRefOf(store: EntityStore, holder: number): EntityRef {
  return { id: store.targetId[holder], gen: store.targetGen[holder] };
}

export function isSameEntity(store: EntityStore, ref: EntityRef): boolean {
  return store.isAlive(ref.id) && store.gen[ref.id] === ref.gen;
}
