import { describe, expect, it } from "vitest";
import { STRUCTURE_QUEUE } from "../../src/sim/production-state";
import type { Sim } from "../../src/sim/tick";
import { playRestraint, sendEveryFighter } from "./support/restraintGame";

const RUN_TICKS = 9000;
const TEST_TIMEOUT_MS = 120_000;
const ENEMY = 1;
const RUSH_TICK = 1500;

/** Wyrms off: the subject is the AI after contact, and a walking rush through wyrm country dies on seed luck. The passive run on the shipped level, wyrms on, is in enemy-ai-spends-meridian and enemy-ai-spends-tessarine. */
function play(factions: string[]): Sim {
  const scripts = [{ tick: RUSH_TICK, act: sendEveryFighter }];
  return playRestraint(factions, 5, { ticks: RUN_TICKS, scripts, wyrms: false }).sim;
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
