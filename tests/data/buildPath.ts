import type { GameData } from "../../src/data/loader";
import type { StructureDef } from "../../src/data/schema";

const PER_MILLE = 1000;
const MARGIN_PERCENT = 115;
const PERCENT = 100;

export interface UnitPath {
  readonly structures: string[];
  readonly total: number;
}

const structureOf = (data: GameData, id: string): StructureDef => {
  const found = data.structures.get(id);
  if (!found) throw new Error(`missing structure ${id}`);
  return found;
};

const collectRequired = (data: GameData, id: string, into: Set<string>): void => {
  if (into.has(id)) return;
  into.add(id);
  for (const need of structureOf(data, id).requires) collectRequired(data, need, into);
};

const depth = (data: GameData, id: string): number =>
  Math.max(-1, ...structureOf(data, id).requires.map((r) => depth(data, r))) + 1;

const pathVia = (data: GameData, producer: string): string[] => {
  const needed = new Set<string>();
  collectRequired(data, producer, needed);
  needed.delete("yard");
  return [...needed].sort((a, b) => depth(data, a) - depth(data, b));
};

const structureTotal = (data: GameData, ids: string[]): number =>
  ids.reduce((sum, id) => sum + structureOf(data, id).cost, 0);

export function cheapestPathToUnit(data: GameData, houseId: string, unitId: string): UnitPath {
  const house = data.factions.get(houseId);
  const unit = data.units.get(unitId);
  if (!house || !unit) throw new Error(`missing ${houseId} or ${unitId}`);
  const unitCost = (unit.cost * house.modifiers.unitCost) / PER_MILLE;
  const options = unit.producedBy
    .filter((id) => house.structures.includes(id))
    .map((producer) => pathVia(data, producer))
    .map((structures) => ({ structures, total: structureTotal(data, structures) + unitCost }));
  const cheapest = Math.min(...options.map((o) => o.total));
  const best = options.find((o) => o.total === cheapest);
  if (!best) throw new Error(`${houseId} cannot produce ${unitId}`);
  return best;
}

export const fitsWithMargin = (total: number, supplies: number): boolean =>
  total * MARGIN_PERCENT <= supplies * PERCENT;

export function lowestPowerAtConsumer(data: GameData, order: string[]): number {
  let running = 0;
  let lowest = Number.POSITIVE_INFINITY;
  for (const id of order) {
    running += structureOf(data, id).power;
    if (structureOf(data, id).power < 0) lowest = Math.min(lowest, running);
  }
  return Math.min(lowest, running);
}

export const totalCost = (data: GameData, ids: string[]): number => structureTotal(data, ids);
