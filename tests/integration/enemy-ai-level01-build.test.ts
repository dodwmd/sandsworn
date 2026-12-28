import { describe, expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { createSimFromInit } from "../../src/worker/simFactory";

const RUN_TICKS = 6100;
const SEED = 42;

interface Expectation {
  readonly player: string;
  readonly enemy: string;
  readonly firstWaveUnits: number;
  readonly firstWaveBy: number;
}

const EXPECTED: readonly Expectation[] = [
  { player: "meridian", enemy: "tessarine", firstWaveUnits: 4, firstWaveBy: 6001 },
  { player: "tessarine", enemy: "meridian", firstWaveUnits: 2, firstWaveBy: 6901 },
];

function play(factions: string[]): Sim {
  const sim = createSimFromInit({ type: "init", level: "level-01", factions, seed: SEED });
  for (let tick = 0; tick < RUN_TICKS + 900; tick++) sim.step();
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
  ({ player, enemy, firstWaveUnits, firstWaveBy }) => {
    const sim = play([player, enemy]);

    it("still has room to place its barracks and its factory", () => {
      expect(placedIds(sim)).toEqual(expect.arrayContaining(["barracks", "factory"]));
    });

    it("sends its first wave no later and no weaker than the level did before starting structures", () => {
      const wave = firstWave(sim);
      expect(wave?.units).toBeGreaterThanOrEqual(firstWaveUnits);
      expect(wave?.tick).toBeLessThanOrEqual(firstWaveBy);
    });
  },
);
