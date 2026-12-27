import { HarvestState } from "../../../src/sim/harvestState";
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

function openSpawnTiles(walls: readonly Tile[], count: number): Tile[] {
  const covered = new Set(
    walls.flatMap(([x, y]) => [`${x},${y}`, `${x + 1},${y}`, `${x},${y + 1}`, `${x + 1},${y + 1}`]),
  );
  const candidates: Tile[] = [];
  for (let y = 34; y < 40; y += 2) {
    for (let x = 1; x < 39; x += 2) candidates.push([x, y]);
  }
  return candidates.filter(([x, y]) => !covered.has(`${x},${y}`)).slice(0, count);
}

export function crowd(count: number, speed: number, walls: readonly Tile[] = []): Sim {
  const sim = makeEconomySim({ harvesterSpeed: speed, size: 40 });
  spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
  for (const [x, y] of FIELD) sim.world.grid.setGlint(x, y, 100000);
  for (const wall of walls) spawnAt(sim, TURRET_DEF, 0, wall);
  const ids = openSpawnTiles(walls, count).map((tile) => spawnAt(sim, HARVESTER_DEF, 0, tile));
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

export function gapQueue(count: number, speed: number): { sim: Sim; ids: number[] } {
  const sim = makeEconomySim({ harvesterSpeed: speed, size: 40 });
  spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
  for (const [x, y] of FIELD) sim.world.grid.setGlint(x, y, 100000);
  for (const wall of wallsWithGap([14], 19)) spawnAt(sim, TURRET_DEF, 0, wall);
  const ids = Array.from({ length: count }, (_, i) =>
    spawnAt(sim, HARVESTER_DEF, 0, [17 + (i % 11) * 2, 26 + Math.floor(i / 11) * 2]),
  );
  sim.submit(harvestCommand(ids, 10, 18), 0);
  return { sim, ids };
}

export function longestWithoutUnloading(sim: Sim, ids: readonly number[], ticks: number): number {
  const { store } = sim.world;
  const last = ids.map(() => 0);
  const cargo = ids.map((id) => store.cargo[id]);
  let longest = 0;
  for (let tick = 1; tick <= ticks; tick++) {
    sim.step();
    ids.forEach((id, index) => {
      if (store.cargo[id] < cargo[index] && store.state[id] === HarvestState.Unloading) {
        longest = Math.max(longest, tick - last[index]);
        last[index] = tick;
      }
      cargo[index] = store.cargo[id];
    });
  }
  return Math.max(longest, ...last.map((tick) => ticks - tick));
}
