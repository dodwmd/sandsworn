import type { GameData } from "../data/loader";
import type { FactionDef, LevelDef, StartingUnit } from "../data/schema";
import { resolveStartingUnit } from "../data/startingUnits";
import { createDefLookup, EntityKind, type DefLookup } from "./defs";
import { fromInt } from "./fixed";
import { findNearestFree } from "./nearestFree";
import { occupiedTiles } from "./occupancy";
import { modifierOf, scaled } from "./production-math";
import { spawnEntity, type World } from "./world";
import type { YardSite } from "./yardSite";

const SEATS = ["player", "enemy"] as const;

interface Spawner {
  readonly world: World;
  readonly data: GameData;
  readonly defs: DefLookup;
  readonly occupied: Set<number>;
}

interface Tile {
  readonly x: number;
  readonly y: number;
}

function centreOf({ yard, at }: YardSite): Tile {
  const { w, h } = yard.def.footprint;
  return { x: at.x + Math.floor(w / 2), y: at.y + Math.floor(h / 2) };
}

function claimTileBeside(spawner: Spawner, site: YardSite, unitId: string): Tile {
  const { grid } = spawner.world;
  const spot = findNearestFree(
    grid,
    centreOf(site),
    (x, y) => spawner.occupied.has(grid.idx(x, y)),
    Math.max(grid.width, grid.height),
  );
  if (!spot) {
    const where = `${String(site.at.x)},${String(site.at.y)}`;
    const seat = String(site.seat.id);
    throw new Error(`no free tile for starting unit '${unitId}' of seat ${seat} near ${where}`);
  }
  spawner.occupied.add(grid.idx(spot.x, spot.y));
  return spot;
}

function spawnOne(spawner: Spawner, site: YardSite, faction: FactionDef, unitId: string): void {
  const entry = spawner.defs.unit(unitId);
  if (!entry) throw new Error(`starting unit '${unitId}' has no definition`);
  const spot = claimTileBeside(spawner, site, unitId);
  spawnEntity(spawner.world, {
    def: entry.index,
    kind: EntityKind.unit,
    owner: site.seat.id,
    x: fromInt(spot.x),
    y: fromInt(spot.y),
    hp: Math.max(1, scaled(entry.def.hp, modifierOf(faction, "unitHealth"))),
  });
}

function spawnEntries(
  spawner: Spawner,
  site: YardSite,
  faction: FactionDef,
  entries: readonly StartingUnit[],
): void {
  for (const entry of entries) {
    const unit = resolveStartingUnit(spawner.data, faction, entry);
    if (!unit) throw new Error(`faction '${faction.id}' cannot field a starting unit`);
    for (let n = 0; n < entry.count; n++) spawnOne(spawner, site, faction, unit.id);
  }
}

export function spawnStartingUnits(
  world: World,
  data: GameData,
  level: LevelDef,
  sites: readonly YardSite[],
): void {
  const defs = createDefLookup(data);
  const spawner = { world, data, defs, occupied: occupiedTiles(world, defs) };
  sites.forEach((site, index) => {
    const faction = data.factions.get(site.seat.factionId);
    if (!faction) throw new Error(`unknown faction '${site.seat.factionId}'`);
    spawnEntries(spawner, site, faction, level.startingUnits[SEATS[index]]);
  });
}
