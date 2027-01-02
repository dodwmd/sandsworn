import { toInt } from "../../../src/sim/fixed";
import { EntityKind, type DefLookup } from "../../../src/sim/defs";
import { NOT_CARRIED } from "../../../src/sim/lift/liftCargo";
import type { QueueItem } from "../../../src/sim/production-state";
import { committedSupplies } from "../../../src/sim/production-queue";
import type { Sim } from "../../../src/sim/tick";

export const HUMAN = 0;

interface Tile {
  readonly x: number;
  readonly y: number;
}

export interface HouseScript {
  readonly structures: readonly string[];
  readonly sites: Readonly<Record<string, Tile>>;
  readonly army: readonly string[];
  readonly harvesters: number;
  readonly fields: readonly Tile[];
  readonly firstArmy: number;
  readonly waveSize: number;
  readonly firstLaunchTick: number;
  readonly homeGuard: number;
  readonly rally: Tile;
  readonly staging: Tile;
  readonly target: Tile;
}

export interface HouseView {
  readonly sim: Sim;
  readonly defs: DefLookup;
  readonly script: HouseScript;
  readonly requested: Set<string>;
  readonly hasRally: (producer: number) => boolean;
  readonly structureNames: () => string[];
  readonly structureIdsOf: () => number[];
  readonly unitsNamed: (name: string) => number[];
  readonly armyIds: () => number[];
  readonly affordable: (cost: number) => boolean;
  readonly priceOf: (unitId: string) => number;
  readonly commit: (cost: number) => void;
  readonly nearestStockedField: () => Tile;
  readonly newDecision: () => void;
  readonly structureQueue: () => { index: number; ready: boolean }[];
  readonly producing: (producer: number) => boolean;
  readonly unitQueued: (unitId: string) => boolean;
  readonly structureName: (id: number) => string;
  readonly distanceTo: (id: number, x: number, y: number) => number;
}

export function createHouseView(sim: Sim, defs: DefLookup, script: HouseScript): HouseView {
  const { world } = sim;
  const { store } = world;
  const mine = (kind: number): number[] =>
    [...store.alive()].filter((id) => store.owner[id] === HUMAN && store.kind[id] === kind);
  const unitName = (id: number): string => defs.unitAt(store.def[id])?.id ?? "?";
  const structureName = (id: number): string => defs.structureAt(store.def[id])?.id ?? "?";
  let pending = 0;
  const FIELD_RADIUS = 4;
  const remaining = (field: Tile): number => {
    let sum = 0;
    for (let dy = -FIELD_RADIUS; dy <= FIELD_RADIUS; dy++) {
      for (let dx = -FIELD_RADIUS; dx <= FIELD_RADIUS; dx++) {
        sum += world.grid.glint(field.x + dx, field.y + dy);
      }
    }
    return sum;
  };
  const items = (): QueueItem[] => world.production.items.filter((item) => item.player === HUMAN);
  return {
    sim,
    defs,
    script,
    structureName,
    requested: new Set<string>(),
    hasRally: (producer) => world.production.rally.has(producer),
    distanceTo: (id, x, y) =>
      Math.max(Math.abs(toInt(store.x[id]) - x), Math.abs(toInt(store.y[id]) - y)),
    structureIdsOf: () => mine(EntityKind.structure),
    structureNames: () => mine(EntityKind.structure).map(structureName),
    unitsNamed: (name) => mine(EntityKind.unit).filter((id) => unitName(id) === name),
    armyIds: () =>
      mine(EntityKind.unit).filter(
        (id) => script.army.includes(unitName(id)) && store.carriedBy[id] === NOT_CARRIED,
      ),
    affordable: (cost) =>
      world.players[HUMAN].supplies - committedSupplies(world, HUMAN) - pending >= cost,
    priceOf: (unitId) => {
      const list = defs.unit(unitId)?.def.cost ?? Infinity;
      const faction = defs.faction(world.players[HUMAN].factionId);
      return Math.floor((list * (faction?.modifiers.unitCost ?? 1000)) / 1000);
    },
    commit: (cost) => {
      pending += cost;
    },
    nearestStockedField: () =>
      script.fields.find((field) => remaining(field) > 0) ?? script.fields[0],
    newDecision: () => {
      pending = 0;
    },
    structureQueue: () => items().filter((item) => item.producerId < 0),
    producing: (producer) => items().some((item) => item.producerId === producer),
    unitQueued: (unitId) =>
      items().some((item) => item.producerId >= 0 && item.index === defs.unit(unitId)?.index),
  };
}
