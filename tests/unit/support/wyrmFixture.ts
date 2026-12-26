import { fromInt } from "../../../src/sim/fixed";
import { Sim } from "../../../src/sim/tick";
import type { Terrain } from "../../../src/sim/terrain";
import { Vibration } from "../../../src/sim/vibration";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";
import { installWyrms } from "../../../src/sim/wyrm";
import { wyrmTable, type WyrmSource } from "../../../src/sim/wyrmParams";

export const WYRM = 0;
export const PREY = 1;
export const HUT = 2;
export const SIZE = 12;

const wyrmBehavior = { roamSpeed: 500, huntSpeed: 1000, devourRange: 1000, roamRadius: 3000 };

export const source: WyrmSource = {
  structures: new Map([["hut", {}]]),
  units: new Map([
    ["wyrm", { wyrm: wyrmBehavior }],
    ["prey", {}],
  ]),
};

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
];

export interface Rig {
  readonly sim: Sim;
  readonly vibration: Vibration;
}

export function rig(seed = 1, tiles?: readonly Terrain[]): Rig {
  const world = createWorld({ width: SIZE, height: SIZE, seed, players, tiles });
  const sim = new Sim(world);
  const vibration = new Vibration(SIZE, SIZE);
  installWyrms(sim, wyrmTable(source), vibration);
  return { sim, vibration };
}

export function tilesWith(rocks: readonly (readonly [number, number])[]): Terrain[] {
  const tiles = Array.from({ length: SIZE * SIZE }, (): Terrain => "sand");
  for (const [x, y] of rocks) tiles[y * SIZE + x] = "rock";
  return tiles;
}

export function spawnWyrm(sim: Sim, x: number, y: number): number {
  return spawnEntity(sim.world, { def: WYRM, kind: 1, owner: -1, x: fromInt(x), y: fromInt(y), hp: 9 });
}

export function spawnPrey(sim: Sim, x: number, y: number, kind = 1, def = PREY): number {
  return spawnEntity(sim.world, { def, kind, owner: 0, x: fromInt(x), y: fromInt(y), hp: 9 });
}
