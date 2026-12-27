import type { Sim } from "../../../src/sim/tick";
import {
  HARVESTER_DEF,
  REFINERY_DEF,
  TURRET_DEF,
  harvestCommand,
  makeEconomySim,
  spawnAt,
} from "./economyFixture";

export type Tile = readonly [number, number];

const WINDOW = 500;
const FIELD: readonly Tile[] = [
  [10, 18],
  [11, 18],
  [10, 19],
  [11, 19],
];

export function wallsWithGap(columns: readonly number[], below: number): Tile[] {
  const walls: Tile[] = [];
  for (const x of columns) {
    for (let y = 0; y <= 16; y += 2) walls.push([x, y]);
    for (let y = below; y < 40; y += 2) walls.push([x, y]);
  }
  return walls;
}

export function crowd(count: number, speed: number, walls: readonly Tile[] = []): Sim {
  const sim = makeEconomySim({ harvesterSpeed: speed, size: 40 });
  spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
  for (const [x, y] of FIELD) sim.world.grid.setGlint(x, y, 100000);
  for (const wall of walls) spawnAt(sim, TURRET_DEF, 0, wall);
  const ids = Array.from({ length: count }, (_, i) =>
    spawnAt(sim, HARVESTER_DEF, 0, [1 + (i % 19) * 2, 34 + Math.floor(i / 19) * 2]),
  );
  sim.submit(harvestCommand(ids, 10, 18), 0);
  return sim;
}

export function windowGains(sim: Sim, windows: number): number[] {
  const gains: number[] = [];
  for (let window = 0; window < windows; window++) {
    const before = sim.world.players[0].supplies;
    for (let tick = 0; tick < WINDOW; tick++) sim.step();
    gains.push(sim.world.players[0].supplies - before);
  }
  return gains;
}
