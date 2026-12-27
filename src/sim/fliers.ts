import type { EntityStore } from "./entities";
import type { Footprint } from "./footprints";

export type FlierLookup = (def: number) => boolean;

export interface GroundView {
  readonly footprints: readonly Footprint[];
  readonly isFlier: FlierLookup;
}

interface UnitClassSource {
  unitAt(index: number): { readonly class: string } | undefined;
}

export function flierLookup(defs: UnitClassSource): FlierLookup {
  return (def) => defs.unitAt(def)?.class === "air";
}

export function isGroundBody(store: EntityStore, isFlier: FlierLookup, id: number): boolean {
  return store.carriedBy[id] < 0 && !isFlier(store.def[id]);
}
