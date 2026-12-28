import type { GameData } from "../data/loader";
import { resolveEnemyFaction } from "../data/enemyPlan";
import type { FactionDef, LevelDef } from "../data/schema";
import { createDefLookup, type DefLookup, type DefSource } from "./defs";
import { seedGlintFields } from "./glintSeeding";
import { layStartingSlabs } from "./startingSlabs";
import { spawnStartingStructures } from "./startingStructureSpawn";
import { spawnStartingUnits } from "./startingUnitSpawn";
import { trySpawnStructure } from "./structureSpawn";
import { spawnLevelWyrms } from "./wyrmSpawn";
import { createWorld, type Player, type World } from "./world";
import type { YardSite } from "./yardSite";

export interface LevelInit {
  readonly seed: number;
  readonly factions: readonly string[];
}

type YardEntry = YardSite["yard"];

const STARTS = 2;

function playersFor(init: LevelInit, level: LevelDef): Player[] {
  return init.factions.map((factionId, id) => ({
    id,
    factionId,
    supplies: level.startingSupplies,
    powerProduced: 0,
    powerUsed: 0,
    isAI: id > 0,
  }));
}

function factionOf(data: GameData, factionId: string): FactionDef {
  const faction = data.factions.get(factionId);
  if (!faction) throw new Error(`unknown faction '${factionId}'`);
  return faction;
}

function checkSeats(data: GameData, level: LevelDef, factions: readonly string[]): void {
  factions.forEach((id) => factionOf(data, id));
  if (factions.length > STARTS) {
    throw new Error(
      `level '${level.id}' has ${String(STARTS)} starts but ${String(factions.length)} seats`,
    );
  }
  if (factions.length < STARTS) return;
  const enemy = resolveEnemyFaction(level, factions[0], data.factions.keys());
  if (enemy !== factions[1]) {
    throw new Error(`level '${level.id}' enemy is '${enemy}' but seat 1 is '${factions[1]}'`);
  }
}

function yardOf(data: GameData, defs: DefLookup, factionId: string): YardEntry {
  const { structures } = factionOf(data, factionId);
  const found = [...data.structures].find(
    ([id, def]) => def.function === "yard" && structures.includes(id),
  );
  const yard = found && defs.structure(found[0]);
  if (!yard) throw new Error(`faction '${factionId}' has no yard`);
  return yard;
}

function spawnYard(world: World, defs: DefLookup, { seat, yard, at }: YardSite): void {
  const spawn = { entry: yard, tile: at, owner: seat.id, hp: yard.def.hp };
  const result = trySpawnStructure(world, defs, spawn);
  if (!result.ok) {
    const where = `${String(at.x)},${String(at.y)}`;
    throw new Error(`yard of '${seat.factionId}' cannot be placed at ${where} (${result.reason})`);
  }
}

function spawnStartingYards(world: World, source: DefSource, level: LevelDef): YardSite[] {
  const { data, defs } = source;
  const starts = [level.playerStart, level.enemy.start];
  return world.players.map((seat, index) => {
    const faction = factionOf(data, seat.factionId);
    const site = { seat, faction, yard: yardOf(data, defs, seat.factionId), at: starts[index] };
    spawnYard(world, defs, site);
    return site;
  });
}

export function createLevelWorld(data: GameData, level: LevelDef, init: LevelInit): World {
  const { map } = level;
  if (!("tiles" in map)) throw new Error(`level '${level.id}' uses a generated map`);
  checkSeats(data, level, init.factions);
  const world = createWorld({
    width: map.width,
    height: map.height,
    seed: init.seed,
    players: playersFor(init, level),
    tiles: map.tiles,
  });
  layStartingSlabs(world.grid, level.startingSlabs);
  seedGlintFields(world.grid, level.glintFields);
  const source = { data, defs: createDefLookup(data) };
  const sites = spawnStartingYards(world, source, level);
  spawnStartingStructures(world, source.defs, level, sites);
  spawnStartingUnits(world, source, level, sites);
  spawnLevelWyrms(world, level.wyrms, source);
  return world;
}
