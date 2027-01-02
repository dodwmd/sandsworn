import type { StructureDef, UnitDef } from "../../../src/data/schema";
import { structure as buildStructure, unit as buildUnit } from "../support/defBuilders";
import { defIndexOf } from "../support/defIndex";
import type { Command } from "../../../src/sim/commands";
import { createDefLookup, EntityKind, type DefLookup, type DefTables } from "../../../src/sim/defs";
import { installEconomy } from "../../../src/sim/economy";
import { economyTables } from "../../../src/sim/economyTables";
import { flierLookup } from "../../../src/sim/fliers";
import { fromInt } from "../../../src/sim/fixed";
import { footprintTable } from "../../../src/sim/footprints";
import { installFlight } from "../../../src/sim/flight";
import { installLifter } from "../../../src/sim/lift/lifter";
import { liftTable } from "../../../src/sim/lift/liftTable";
import { installMovement } from "../../../src/sim/movement";
import { Sim } from "../../../src/sim/tick";
import { defSpeedTable } from "../../../src/sim/unitSpeeds";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";

export const CAPACITY = 20;
export const RATE = 5;
export const UNLOAD_RATE = 4;
export const CREDITS_PER_UNIT = 3;
const TILES_PER_TICK = 1000;

const structure = (id: string, patch: Partial<StructureDef>): StructureDef =>
  buildStructure(id, { cost: 0, buildTime: 1, hp: 100, sight: 1000, ...patch });

const unit = (id: string, patch: Partial<UnitDef>): UnitDef =>
  buildUnit(id, {
    class: "vehicle",
    cost: 0,
    buildTime: 1,
    hp: 100,
    speed: TILES_PER_TICK,
    ...patch,
  });

interface Harvest {
  capacity: number;
  rate: number;
}

function tablesFor(
  harvest: Harvest = { capacity: CAPACITY, rate: RATE },
  harvesterSpeed = TILES_PER_TICK,
): DefTables {
  const byId = <T extends { id: string }>(defs: T[]): Map<string, T> =>
    new Map(defs.map((def) => [def.id, def]));
  return {
    factions: new Map(),
    structures: byId([
      structure("refinery", {
        footprint: { w: 3, h: 2 },
        function: "refinery",
        refine: { unloadRate: UNLOAD_RATE, creditsPerUnit: CREDITS_PER_UNIT },
      }),
      structure("turret", { function: "turret" }),
    ]),
    units: byId([
      unit("harvester", { class: "harvester", harvest, speed: harvesterSpeed }),
      unit("tank", {}),
      unit("lifter", { class: "air", lift: { capacity: 1 }, speed: TILES_PER_TICK }),
      unit("statue", { speed: 0 }),
    ]),
  };
}

export const TABLES = tablesFor();
const DEFS: DefLookup = createDefLookup(TABLES);

export const REFINERY_DEF = defIndexOf(TABLES, "refinery");
export const TURRET_DEF = defIndexOf(TABLES, "turret");
export const HARVESTER_DEF = defIndexOf(TABLES, "harvester");
export const TANK_DEF = defIndexOf(TABLES, "tank");
export const STATUE_DEF = defIndexOf(TABLES, "statue");
export const LIFTER_DEF = defIndexOf(TABLES, "lifter");
const STRUCTURE_COUNT = TABLES.structures.size;
export const DEF_COUNT = STRUCTURE_COUNT + TABLES.units.size;

const players = (): Player[] => [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 50, powerProduced: 0, powerUsed: 0, isAI: true },
];

export interface SimOptions {
  harvest?: Harvest;
  harvesterSpeed?: number;
  movement?: boolean;
  size?: number;
  height?: number;
}

export function makeEconomySim({
  harvest,
  harvesterSpeed,
  movement = true,
  size = 24,
  height = size,
}: SimOptions = {}): Sim {
  const custom = harvest !== undefined || harvesterSpeed !== undefined;
  const tables = custom ? tablesFor(harvest, harvesterSpeed) : TABLES;
  const defs = custom ? createDefLookup(tables) : DEFS;
  const sim = new Sim(createWorld({ width: size, height, seed: 3, players: players() }));
  const footprints = footprintTable(tables, defs);
  const isFlier = flierLookup(defs);
  const speeds = defSpeedTable(tables, defs);
  if (movement) installMovement(sim, speeds, footprints, isFlier);
  installEconomy(sim, economyTables(tables, defs, speeds), { footprints, isFlier });
  return sim;
}

export function withLifter(sim: Sim): Sim {
  const speeds = defSpeedTable(TABLES, DEFS);
  const ground = { footprints: footprintTable(TABLES, DEFS), isFlier: flierLookup(DEFS) };
  installFlight(sim, speeds, ground.isFlier);
  installLifter(sim, liftTable(TABLES), speeds, ground);
  return sim;
}

export function spawnAt(
  sim: Sim,
  def: number,
  owner: number,
  tile: readonly [number, number],
): number {
  const [x, y] = tile;
  const kind = def < STRUCTURE_COUNT ? EntityKind.structure : EntityKind.unit;
  return spawnEntity(sim.world, { def, kind, owner, x: fromInt(x), y: fromInt(y), hp: 100 });
}

export function runTicks(sim: Sim, count: number): void {
  for (let i = 0; i < count; i++) sim.step();
}

export function harvestCommand(unitIds: number[], x: number, y: number): Command {
  return { type: "harvest", unitIds, x, y };
}

export interface Scene {
  sim: Sim;
  harvester: number;
  refinery: number;
}

export function scene(glintAmount = 1000): Scene {
  const sim = makeEconomySim();
  sim.world.grid.setGlint(6, 2, glintAmount);
  const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
  const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
  return { sim, harvester, refinery };
}

export function order(sim: Sim, ids: number[], x = 6, y = 2): void {
  sim.submit(harvestCommand(ids, x, y), 0);
}

export function stateOf(sim: Sim, id: number): number {
  return sim.world.store.state[id];
}

export function cargoOf(sim: Sim, id: number): number {
  return sim.world.store.cargo[id];
}

export function suppliesOf(sim: Sim, player = 0): number {
  return sim.world.players[player].supplies;
}

export function digest(sim: Sim): string {
  const { world } = sim;
  const end = world.store.highWater;
  return JSON.stringify({
    snapshot: sim.snapshot(),
    supplies: world.players.map((p) => p.supplies),
    glints: Array.from(world.grid.glints),
    cargo: Array.from(world.store.cargo.slice(0, end)),
    state: Array.from(world.store.state.slice(0, end)),
  });
}

export const SPEEDS = defSpeedTable(TABLES, DEFS);
