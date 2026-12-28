import type { LevelDef } from "../data/schema";
import { SEATS } from "../data/seatHouses";
import type { DefLookup } from "./defs";
import { spawnSeatStructure } from "./structureSpawn";
import type { World } from "./world";
import type { YardSite } from "./yardSite";

export function spawnStartingStructures(
  world: World,
  defs: DefLookup,
  level: LevelDef,
  sites: readonly YardSite[],
): void {
  sites.forEach((site, index) => {
    for (const { structure, x, y } of level.startingStructures[SEATS[index]]) {
      const entry = defs.structure(structure);
      if (!entry) throw new Error(`unknown starting structure '${structure}'`);
      spawnSeatStructure(world, defs, site.seat, { entry, tile: { x, y } });
    }
  });
}
