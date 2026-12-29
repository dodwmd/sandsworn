import { describe, expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { createSimFromInit } from "../../src/worker/simFactory";

const RUN_TICKS = 7000;
const SEED = 42;

interface Expectation {
  readonly player: string;
  readonly enemy: string;
  readonly firstWaveUnits: number;
  readonly firstWaveBy: number;
  readonly producers: readonly string[];
}

const EXPECTED: readonly Expectation[] = [
  {
    player: "meridian",
    enemy: "tessarine",
    firstWaveUnits: 4,
    firstWaveBy: 6001,
    producers: ["barracks", "factory", "tessarine-caravan-post"],
  },
  {
    player: "tessarine",
    enemy: "meridian",
    firstWaveUnits: 4,
    firstWaveBy: 6001,
    producers: ["barracks", "factory", "meridian-slab-works"],
  },
];

function play(factions: string[]): Sim {
  const sim = createSimFromInit({ type: "init", level: "level-01", factions, seed: SEED });
  for (let tick = 0; tick < RUN_TICKS; tick++) sim.step();
  return sim;
}

function placedIds(sim: Sim): string[] {
  return sim.generatedLog.flatMap(({ command }) =>
    command.type === "placeStructure" ? [command.structureId] : [],
  );
}

function firstWave(sim: Sim): { units: number; tick: number } | undefined {
  const entry = sim.generatedLog.find(({ command }) => command.type === "attackMove");
  return entry?.command.type === "attackMove"
    ? { units: entry.command.unitIds.length, tick: entry.tick }
    : undefined;
}

describe.each(EXPECTED)(
  "level-01 enemy $enemy against a $player player",
  ({ player, enemy, firstWaveUnits, firstWaveBy, producers }) => {
    const sim = play([player, enemy]);

    it("still has room to place every producer its waves need", () => {
      expect(placedIds(sim)).toEqual(expect.arrayContaining([...producers]));
    });

    it("sends its authored first wave at the first wave tick", () => {
      const wave = firstWave(sim);
      expect(wave?.units).toBeGreaterThanOrEqual(firstWaveUnits);
      expect(wave?.tick).toBeLessThanOrEqual(firstWaveBy);
    });
  },
);
