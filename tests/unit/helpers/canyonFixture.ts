import type { Sim } from "../../../src/sim/tick";
import {
  HARVESTER_DEF,
  REFINERY_DEF,
  TURRET_DEF,
  harvestCommand,
  makeEconomySim,
  spawnAt,
} from "./economyFixture";
import type { Tile } from "./crowdFixture";

export type CanyonVariant = "fieldout" | "fieldoutpocket" | "both";

const CORRIDOR_COLUMNS = [8, 10, 12, 14, 16, 18, 20, 22, 24, 26];

function corridorWalls(): Tile[] {
  const walls: Tile[] = [];
  for (const x of CORRIDOR_COLUMNS) {
    for (let y = 0; y < 40; y += 2) if (y !== 18) walls.push([x, y]);
    walls.push([x, 19]);
  }
  return walls;
}

function canyonWalls(): Tile[] {
  return [0, 2, 4, 6].flatMap((x): Tile[] => [
    [x, 16],
    [x, 20],
  ]);
}

function pocketWalls(refinery: Tile): Tile[] {
  const [rx, ry] = refinery;
  const walls: Tile[] = [];
  for (const x of [rx - 2, rx, rx + 2, rx + 4]) walls.push([x, ry - 3], [x, ry + 3]);
  walls.push([rx + 4, ry - 1], [rx + 4, ry + 1], [rx - 2, ry - 2], [rx - 2, ry + 1]);
  return walls;
}

function sidePocketWalls(): Tile[] {
  const walls: Tile[] = [];
  for (const x of [28, 30, 32, 34]) walls.push([x, 15], [x, 21]);
  walls.push([34, 17], [34, 19], [28, 16], [28, 19]);
  return walls;
}

function layout(variant: CanyonVariant): { refinery: Tile; walls: Tile[] } {
  if (variant === "fieldout") {
    return { refinery: [32, 26], walls: [...corridorWalls(), ...canyonWalls()] };
  }
  if (variant === "fieldoutpocket") {
    return {
      refinery: [32, 28],
      walls: [...corridorWalls(), ...canyonWalls(), ...pocketWalls([32, 28])],
    };
  }
  return {
    refinery: [30, 18],
    walls: [...corridorWalls(), ...sidePocketWalls(), ...canyonWalls()],
  };
}

function corridorSpawn(index: number): Tile {
  const x = 9 + index;
  if (x >= 27) throw new Error("the corridor holds at most 18 harvesters");
  return [x, 18];
}

function spawnTile(variant: CanyonVariant, index: number): Tile {
  if (variant === "both") return corridorSpawn(index);
  return [29 + (index % 5) * 2, 6 + Math.floor(index / 5) * 2];
}

export function canyonCrowd(variant: CanyonVariant, count: number, speed: number): Sim {
  const sim = makeEconomySim({ harvesterSpeed: speed, size: 40 });
  const { refinery, walls } = layout(variant);
  spawnAt(sim, REFINERY_DEF, 0, refinery);
  for (const [x, y] of [
    [2, 18],
    [3, 18],
    [2, 19],
    [3, 19],
  ])
    sim.world.grid.setGlint(x, y, 100000);
  for (const wall of walls) spawnAt(sim, TURRET_DEF, 0, wall);
  const ids = Array.from({ length: count }, (_, i) =>
    spawnAt(sim, HARVESTER_DEF, 0, spawnTile(variant, i)),
  );
  sim.submit(harvestCommand(ids, 2, 18), 0);
  return sim;
}
