import { fromInt } from "../../../src/sim/fixed";
import { installStorm } from "../../../src/sim/stormSystem";
import type { StormSchedule } from "../../../src/sim/storm";
import { Sim } from "../../../src/sim/tick";
import {
  createWorld,
  spawnEntity,
  type EntitySpawn,
  type Player,
  type SimEvent,
} from "../../../src/sim/world";
import { EntityKind } from "../../../src/sim/defs";
import type { Terrain } from "../../../src/sim/terrain";
import { defs, SCOUT } from "./fogFixture";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

export const WIDTH = 20;
export const HEIGHT = 20;

export const everywhere: StormSchedule = {
  startTick: 10,
  warningTicks: 5,
  durationTicks: 4,
  unitDirection: { x: fromInt(1), y: 0 },
  speed: 0,
  startOffset: fromInt(100),
  width: fromInt(200),
  damagePerTick: 7,
};

export interface Rig {
  readonly sim: Sim;
  unit(x: number, y: number, hp?: number, owner?: number): number;
  structure(def: number, x: number, y: number): number;
  hp(id: number): number;
  run(ticks: number): SimEvent[];
}

export function rig(schedules: readonly StormSchedule[], rocks: readonly number[][] = []): Rig {
  const tiles: Terrain[] = new Array<Terrain>(WIDTH * HEIGHT).fill("sand");
  for (const [x, y] of rocks) tiles[y * WIDTH + x] = "rock";
  const sim = new Sim(createWorld({ width: WIDTH, height: HEIGHT, seed: 3, players, tiles }));
  installStorm(sim, schedules, defs);
  const place = (spawn: EntitySpawn): number =>
    spawnEntity(sim.world, { ...spawn, x: fromInt(spawn.x), y: fromInt(spawn.y) });
  return {
    sim,
    unit: (x, y, hp = 100, owner = 0) =>
      place({ def: SCOUT, kind: EntityKind.unit, owner, x, y, hp }),
    structure: (def, x, y) => place({ def, kind: EntityKind.structure, owner: 0, x, y, hp: 500 }),
    hp: (id) => sim.world.store.hp[id],
    run(ticks) {
      const events: SimEvent[] = [];
      for (let i = 0; i < ticks; i++) events.push(...sim.step());
      return events;
    },
  };
}
