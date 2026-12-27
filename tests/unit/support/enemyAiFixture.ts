import type { GameData } from "../../../src/data/loader";
import type { LevelDef } from "../../../src/data/schema";
import { installGameSystems } from "../../../src/sim/gameSystems";
import { createLevelWorld } from "../../../src/sim/levelWorld";
import { Sim } from "../../../src/sim/tick";
import type { World } from "../../../src/sim/world";
import { asymmetricLevel, data, defs } from "./levelWorldFixture";

export { data, defs };

const HOUSES = ["meridian", "tessarine"];
export const ENEMY_SEAT = 1;

export const aiLevel: LevelDef = {
  ...asymmetricLevel,
  id: "ai-asymmetric",
  startingSlabs: [
    { x: 2, y: 4, w: 5, h: 4 },
    { x: 10, y: 5, w: 10, h: 8 },
  ],
  enemy: { ...asymmetricLevel.enemy, start: { x: 13, y: 7 } },
};

export function aiWorld(level: LevelDef = aiLevel, factions: readonly string[] = HOUSES): World {
  return createLevelWorld(data, level, { seed: 7, factions });
}

export function aiSim(
  gameData: GameData = data,
  level: LevelDef = aiLevel,
  prepare: (world: World) => void = () => undefined,
): Sim {
  const world = createLevelWorld(gameData, level, { seed: 7, factions: HOUSES });
  prepare(world);
  const sim = new Sim(world);
  installGameSystems(sim, gameData, level);
  return sim;
}

export function withBuildSpeed(source: GameData, factionId: string, buildSpeed: number): GameData {
  const faction = source.factions.get(factionId);
  if (!faction) throw new Error(`${factionId} missing from shipped data`);
  const modifiers = { ...faction.modifiers, buildSpeed };
  return {
    ...source,
    factions: new Map(source.factions).set(factionId, { ...faction, modifiers }),
  };
}

export function stepTo(sim: Sim, ticks: number): void {
  while (sim.world.tick < ticks) sim.step();
}
