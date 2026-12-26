import { defsInIndexOrder } from "./defs";

const THOUSANDTHS_PER_TILE = 1000;

interface SightDef {
  readonly sight: number;
}

export interface SightSource {
  readonly structures: ReadonlyMap<string, SightDef>;
  readonly units: ReadonlyMap<string, SightDef>;
}

export function sightTable({ structures, units }: SightSource): Int32Array {
  return Int32Array.from(defsInIndexOrder(structures, units), ({ def }) =>
    Math.floor(def.sight / THOUSANDTHS_PER_TILE),
  );
}
