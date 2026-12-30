import { describe, expect, it } from "vitest";
import { STRUCTURE_QUEUE } from "../../src/sim/production-state";
import type { Sim } from "../../src/sim/tick";
import { playRestraint } from "./support/restraintGame";

const RUN_TICKS = 12_500;
const FALLBACK_TICK = 12_000;
const TEST_TIMEOUT_MS = 120_000;
const ENEMY = 1;

function play(factions: string[]): Sim {
  return playRestraint(factions, 5, { ticks: RUN_TICKS }).sim;
}

function commandsOfType(sim: Sim, type: string): Sim["generatedLog"] {
  return sim.generatedLog.filter((entry) => entry.command.type === type);
}

describe.each([
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
])("level-01 with a %s player against a %s enemy, past the first wave", (...factions) => {
  const sim = play(factions);

  it(
    "trains units, probes early and launches its first wave at the fallback",
    () => {
      expect(commandsOfType(sim, "queueUnit").length).toBeGreaterThanOrEqual(1);
      const attacks = commandsOfType(sim, "attackMove");
      const [probe, first] = attacks.map(({ command }) =>
        command.type === "attackMove" ? command : null,
      );
      expect(probe?.unitIds).toHaveLength(1);
      expect(attacks[0].tick).toBeLessThan(FALLBACK_TICK);
      expect(attacks[1].tick).toBeGreaterThanOrEqual(FALLBACK_TICK);
      expect(first?.unitIds.length).toBeGreaterThanOrEqual(2);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "holds no paid-for structure that has nowhere to stand",
    () => {
      const stuck = sim.world.production.items.filter(
        (item) => item.player === ENEMY && item.producerId === STRUCTURE_QUEUE && item.ready,
      );
      expect(stuck).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
