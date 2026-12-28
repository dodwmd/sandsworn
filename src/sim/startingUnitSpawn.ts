import type { LevelDef, StartingUnit } from "../data/schema";
import { resolveStartingUnitWith, type UnitLookup } from "../data/startingUnits";
import { EntityKind, type DefSource, type UnitEntry } from "./defs";
import { fromInt } from "./fixed";
import { findNearestFree } from "./nearestFree";
import { occupiedTiles } from "./occupancy";
import { unitHp } from "./production-math";
import { spawnEntity, type World } from "./world";
import type { YardSite } from "./yardSite";

const SEATS = ["player", "enemy"] as const;

interface Spawner {
  readonly world: World;
  readonly lookup: UnitLookup<UnitEntry>;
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

function spawnOne(spawner: Spawner, site: YardSite, unit: UnitEntry): void {
  const spot = claimTileBeside(spawner, site, unit.def.id);
  spawnEntity(spawner.world, {
    def: unit.index,
    kind: EntityKind.unit,
    owner: site.seat.id,
    x: fromInt(spot.x),
    y: fromInt(spot.y),
    hp: unitHp(unit.def, site.faction),
  });
}

function spawnEntries(spawner: Spawner, site: YardSite, entries: readonly StartingUnit[]): void {
  for (const entry of entries) {
    const unit = resolveStartingUnitWith(spawner.lookup, site.faction, entry);
    if (!unit) {
      const named = "role" in entry ? `role '${entry.role}'` : `unit '${entry.unit}'`;
      throw new Error(`faction '${site.faction.id}' cannot field starting ${named}`);
    }
    for (let n = 0; n < entry.count; n++) spawnOne(spawner, site, unit);
  }
}

export function spawnStartingUnits(
  world: World,
  source: DefSource,
  level: LevelDef,
  sites: readonly YardSite[],
): void {
  const lookup = {
    get: (id: string) => source.defs.unit(id),
    def: (entry: UnitEntry) => entry.def,
  };
  const spawner = { lookup, world, occupied: occupiedTiles(world, source.defs) };
  sites.forEach((site, index) => {
    spawnEntries(spawner, site, level.startingUnits[SEATS[index]]);
  });
}
