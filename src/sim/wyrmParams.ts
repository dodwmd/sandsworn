import { defsInIndexOrder, type OrderedDef } from "./defs";
import { ONE } from "./fixed";
import { isFlierClass } from "./fliers";

const THOUSANDTHS_PER_TILE = 1000;

export interface WyrmParams {
  readonly roamSpeed: number;
  readonly huntSpeed: number;
  readonly huntRange: number;
  readonly devourRange: number;
  readonly roamRadius: number;
  readonly devourCooldown: number;
  readonly submergeTicks: number;
  readonly respawnMinPlayerDistance: number;
}

interface WyrmEntry {
  readonly params: WyrmParams | null;
  readonly prey: boolean;
}

export type WyrmTable = readonly WyrmEntry[];

interface WyrmDefSource {
  readonly class: string;
  readonly wyrm?: {
    readonly roamSpeed: number;
    readonly huntSpeed: number;
    readonly huntRange: number;
    readonly devourRange: number;
    readonly roamRadius: number;
    readonly devourCooldown: number;
    readonly submergeTicks: number;
    readonly respawnMinPlayerDistance: number;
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
    devourCooldown: wyrm.devourCooldown,
    submergeTicks: wyrm.submergeTicks,
    respawnMinPlayerDistance: wyrm.respawnMinPlayerDistance,
  };
}

function entryOf(entry: OrderedDef<unknown, WyrmDefSource>): WyrmEntry {
  if (entry.kind !== "unit") return { params: null, prey: false };
  const params = entry.def.wyrm ? paramsOf(entry.def.wyrm) : null;
  return { params, prey: params === null && !isFlierClass(entry.def.class) };
}

export function wyrmTable({ structures, units }: WyrmSource): WyrmTable {
  return defsInIndexOrder(structures, units).map(entryOf);
}

export function warningRangeOf(params: Readonly<Partial<Record<string, number>>>): number {
  const thousandths = params.warningRange;
  if (thousandths === undefined) throw new RangeError("level wyrm params have no warningRange");
  return toFixed(thousandths);
}

function entryAt(table: WyrmTable, def: number): WyrmEntry {
  if (def < 0 || def >= table.length) {
    throw new RangeError(`no wyrm table entry for def ${String(def)}`);
  }
  return table[def];
}

export function wyrmParamsOf(table: WyrmTable, def: number): WyrmParams | null {
  return entryAt(table, def).params;
}

export function requireWyrmParams(table: WyrmTable, def: number): WyrmParams {
  const params = wyrmParamsOf(table, def);
  if (params === null) throw new RangeError(`def ${String(def)} is not a wyrm`);
  return params;
}

export function isPreyDef(table: WyrmTable, def: number): boolean {
  return entryAt(table, def).prey;
}
