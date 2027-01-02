import { describe, expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { playRestraint, sendEveryFighter } from "./support/restraintGame";

const RUN_TICKS = 7000;
const SEED = 42;
const RUSH_TICK = 1000;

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

/** Wyrms off for the same reason as enemy-ai-campaign: the rush must reach the base to release the first wave. The passive run on the shipped level is in enemy-ai-spends-meridian and enemy-ai-spends-tessarine. */
function play(factions: string[]): Sim {
  const scripts = [{ tick: RUSH_TICK, act: sendEveryFighter }];
  return playRestraint(factions, SEED, { ticks: RUN_TICKS, scripts, wyrms: false }).sim;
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

    it("sends its authored first wave at the first wave tick once the player has rushed it", () => {
      const wave = firstWave(sim);
      expect(wave?.units).toBeGreaterThanOrEqual(firstWaveUnits);
      expect(wave?.tick).toBeLessThanOrEqual(firstWaveBy);
    });
  },
);
