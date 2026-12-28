import type { LevelDef } from "../data/schema";
import type { DefLookup } from "./defs";
import { trySpawnStructure } from "./structureSpawn";
import type { World } from "./world";
import type { YardSite } from "./yardSite";

const SEATS = ["player", "enemy"] as const;

type StartingEntry = LevelDef["startingStructures"]["player"][number];

function spawnEntry(world: World, defs: DefLookup, site: YardSite, entry: StartingEntry): void {
  const structure = defs.structure(entry.structure);
  if (!structure) throw new Error(`unknown starting structure '${entry.structure}'`);
  const tile = { x: entry.x, y: entry.y };
  const owner = site.seat.id;
  const result = trySpawnStructure(world, defs, {
    entry: structure,
    tile,
    owner,
    hp: structure.def.hp,
  });
  if (!result.ok) {
    const where = `${String(tile.x)},${String(tile.y)}`;
    throw new Error(
      `${entry.structure} of '${site.seat.factionId}' cannot be placed at ${where} (${result.reason})`,
    );
  }
}

export function spawnStartingStructures(
  world: World,
  defs: DefLookup,
  level: LevelDef,
  sites: readonly YardSite[],
): void {
  sites.forEach((site, index) => {
    for (const entry of level.startingStructures[SEATS[index]]) {
      spawnEntry(world, defs, site, entry);
    }
  });
}
