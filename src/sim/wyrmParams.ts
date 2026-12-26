import { defsInIndexOrder } from "./defs";
import { ONE } from "./fixed";

const THOUSANDTHS_PER_TILE = 1000;

export interface WyrmParams {
  readonly roamSpeed: number;
  readonly huntSpeed: number;
  readonly huntRange: number;
  readonly devourRange: number;
  readonly roamRadius: number;
}

export type WyrmTable = readonly (WyrmParams | null)[];

interface WyrmDefSource {
  readonly wyrm?: {
    readonly roamSpeed: number;
    readonly huntSpeed: number;
    readonly huntRange: number;
    readonly devourRange: number;
    readonly roamRadius: number;
  };
}

export interface WyrmSource {
  readonly structures: ReadonlyMap<string, unknown>;
  readonly units: ReadonlyMap<string, WyrmDefSource>;
}

const toFixed = (thousandths: number): number =>
  Math.floor((thousandths * ONE) / THOUSANDTHS_PER_TILE);

const toTiles = (thousandths: number): number => Math.floor(thousandths / THOUSANDTHS_PER_TILE);

function paramsOf(wyrm: NonNullable<WyrmDefSource["wyrm"]>): WyrmParams {
  return {
    roamSpeed: toFixed(wyrm.roamSpeed),
    huntSpeed: toFixed(wyrm.huntSpeed),
    huntRange: toTiles(wyrm.huntRange),
    devourRange: toFixed(wyrm.devourRange),
    roamRadius: toTiles(wyrm.roamRadius),
  };
}

export function wyrmTable({ structures, units }: WyrmSource): WyrmTable {
  return defsInIndexOrder(structures, units).map((entry) =>
    entry.kind === "unit" && entry.def.wyrm ? paramsOf(entry.def.wyrm) : null,
  );
}

export function wyrmParamsOf(table: WyrmTable, def: number): WyrmParams | null {
  if (def < 0 || def >= table.length) {
    throw new RangeError(`no wyrm table entry for def ${String(def)}`);
  }
  return table[def];
}
