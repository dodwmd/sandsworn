import { describe, expect, it } from "vitest";
import { STRUCTURE_QUEUE } from "../../src/sim/production-state";
import type { Sim } from "../../src/sim/tick";
import { createSimFromInit } from "../../src/worker/simFactory";

const RUN_TICKS = 9000;
const TEST_TIMEOUT_MS = 120_000;
const ENEMY = 1;

function play(factions: string[]): Sim {
  const sim = createSimFromInit({ type: "init", level: "level-01", factions, seed: 5 });
  for (let tick = 0; tick < RUN_TICKS; tick++) sim.step();
  return sim;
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
    "trains units and launches an attack wave",
    () => {
      expect(commandsOfType(sim, "queueUnit").length).toBeGreaterThanOrEqual(1);
      const attacks = commandsOfType(sim, "attackMove");
      expect(attacks.length).toBeGreaterThanOrEqual(1);
      expect(attacks[0].tick).toBeGreaterThan(6000);
      const [first] = attacks.map(({ command }) =>
        command.type === "attackMove" ? command : null,
      );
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
