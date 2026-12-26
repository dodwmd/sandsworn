const THOUSANDTHS_PER_TILE = 1000;

export interface SightDef {
  readonly sight: number;
}

export interface SightTables {
  readonly unit: Int32Array;
  readonly structure: Int32Array;
}

export function sightTable(defs: readonly SightDef[]): Int32Array {
  return Int32Array.from(defs, (def) => Math.floor(def.sight / THOUSANDTHS_PER_TILE));
}
