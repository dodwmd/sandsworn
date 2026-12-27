import type { GameData } from "../data/loader";
import { resolveEnemyFaction } from "../data/enemyPlan";
import type { FactionDef, LevelDef } from "../data/schema";
import { createDefLookup, type DefLookup } from "./defs";
import { canPlaceSlab } from "./placement";
import { trySpawnStructure } from "./structureSpawn";
import { spawnWyrms } from "./wyrmSpawn";
import { createWorld, type Player, type World } from "./world";

export interface LevelInit {
  readonly seed: number;
  readonly factions: readonly string[];
}

type Slab = LevelDef["startingSlabs"][number];

type YardEntry = NonNullable<ReturnType<DefLookup["structure"]>>;

interface YardSite {
  readonly seat: Player;
  readonly yard: YardEntry;
  readonly at: LevelDef["playerStart"];
}

const STARTS = 2;

const SLAB_PROBLEMS = {
  outOfBounds: "is off the map",
  notRock: "is not on rock",
  alreadySlab: "overlaps another slab",
} as const;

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

function layTile(world: World, slab: Slab, x: number, y: number): void {
  const verdict = canPlaceSlab(world.grid, x, y);
  if (!verdict.ok) {
    throw new Error(`starting slab ${slab.x},${slab.y} ${SLAB_PROBLEMS[verdict.reason]}`);
  }
  world.grid.setSlab(x, y, true);
}

function laySlab(world: World, slab: Slab): void {
  for (let y = slab.y; y < slab.y + slab.h; y++) {
    for (let x = slab.x; x < slab.x + slab.w; x++) layTile(world, slab, x, y);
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

function spawnStartingYards(world: World, data: GameData, level: LevelDef): void {
  const defs = createDefLookup(data);
  const starts = [level.playerStart, level.enemy.start];
  world.players.forEach((seat, index) => {
    spawnYard(world, defs, { seat, yard: yardOf(data, defs, seat.factionId), at: starts[index] });
  });
}

function wyrmEntryOf(data: GameData, defs: DefLookup): NonNullable<ReturnType<DefLookup["unit"]>> {
  const found = [...data.units.values()].find((unit) => unit.class === "worm");
  const entry = found && defs.unit(found.id);
  if (!entry) throw new Error("no worm unit is defined");
  return entry;
}

function spawnLevelWyrms(world: World, data: GameData, level: LevelDef): void {
  if (level.wyrms.count === 0) return;
  spawnWyrms(world, wyrmEntryOf(data, createDefLookup(data)), level.wyrms);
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
  for (const slab of level.startingSlabs) laySlab(world, slab);
  spawnStartingYards(world, data, level);
  spawnLevelWyrms(world, data, level);
  return world;
}
