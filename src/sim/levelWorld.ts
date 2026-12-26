import type { GameData } from "../data/loader";
import { OPPOSITE_FACTION, type LevelDef } from "../data/schema";
import { createDefLookup, EntityKind, type DefLookup } from "./defs";
import { fromInt } from "./fixed";
import { occupiedTiles } from "./occupancy";
import { canPlaceSlab, canPlaceStructure } from "./placement";
import { createWorld, spawnEntity, type Player, type World } from "./world";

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

function checkEnemyHouse(level: LevelDef, factions: readonly string[]): void {
  const named = level.enemy.faction;
  if (named === OPPOSITE_FACTION || factions.length < 2 || factions[1] === named) return;
  throw new Error(`level '${level.id}' enemy is '${named}' but seat 1 is '${factions[1]}'`);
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
  const faction = data.factions.get(factionId);
  if (!faction) throw new Error(`unknown faction '${factionId}'`);
  for (const id of faction.structures) {
    const entry = defs.structure(id);
    if (entry?.def.function === "yard") return entry;
  }
  throw new Error(`faction '${factionId}' has no yard`);
}

function spawnYard(world: World, defs: DefLookup, { seat, yard: entry, at }: YardSite): void {
  const occupied = occupiedTiles(world, defs);
  const fit = canPlaceStructure(world.grid, { x: at.x, y: at.y, ...entry.def.footprint }, (index) =>
    occupied.has(index),
  );
  if (!fit.ok) {
    throw new Error(`yard of '${seat.factionId}' cannot be placed at ${at.x},${at.y}`);
  }
  spawnEntity(world, {
    def: entry.index,
    kind: EntityKind.structure,
    owner: seat.id,
    x: fromInt(at.x),
    y: fromInt(at.y),
    hp: entry.def.hp,
  });
}

function spawnStartingYards(world: World, data: GameData, level: LevelDef): void {
  const defs = createDefLookup(data);
  const starts = [level.playerStart, level.enemy.start];
  world.players.slice(0, starts.length).forEach((seat, index) => {
    spawnYard(world, defs, { seat, yard: yardOf(data, defs, seat.factionId), at: starts[index] });
  });
}

export function createLevelWorld(data: GameData, level: LevelDef, init: LevelInit): World {
  const { map } = level;
  if (!("tiles" in map)) throw new Error(`level '${level.id}' uses a generated map`);
  checkEnemyHouse(level, init.factions);
  const world = createWorld({
    width: map.width,
    height: map.height,
    seed: init.seed,
    players: playersFor(init, level),
    tiles: map.tiles,
  });
  for (const slab of level.startingSlabs) laySlab(world, slab);
  spawnStartingYards(world, data, level);
  return world;
}
