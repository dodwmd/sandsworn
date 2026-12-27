import type { GameData } from "../data/loader";
import type { LevelDef, StartingUnit } from "../data/schema";
import { resolveStartingUnit } from "../data/startingUnits";
import { createDefLookup, EntityKind, type DefLookup } from "./defs";
import { fromInt } from "./fixed";
import { findNearestFree } from "./nearestFree";
import { occupiedTiles } from "./occupancy";
import { modifierOf, scaled } from "./production-math";
import { spawnEntity, type World } from "./world";
import type { YardSite } from "./yardSite";

type UnitEntry = NonNullable<ReturnType<DefLookup["unit"]>>;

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

function spawnOne(spawner: Spawner, site: YardSite, unit: UnitEntry): void {
  const spot = claimTileBeside(spawner, site, unit.def.id);
  spawnEntity(spawner.world, {
    def: unit.index,
    kind: EntityKind.unit,
    owner: site.seat.id,
    x: fromInt(spot.x),
    y: fromInt(spot.y),
    hp: Math.max(1, scaled(unit.def.hp, modifierOf(site.faction, "unitHealth"))),
  });
}

function spawnEntries(spawner: Spawner, site: YardSite, entries: readonly StartingUnit[]): void {
  for (const entry of entries) {
    const resolved = resolveStartingUnit(spawner.data, site.faction, entry);
    const unit = resolved && spawner.defs.unit(resolved.id);
    if (!unit) throw new Error(`faction '${site.faction.id}' cannot field a starting unit`);
    for (let n = 0; n < entry.count; n++) spawnOne(spawner, site, unit);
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
    spawnEntries(spawner, site, level.startingUnits[SEATS[index]]);
  });
}
