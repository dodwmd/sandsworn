import { describe, expect, it } from "vitest";
import { STRUCTURE_QUEUE } from "../../src/sim/production-state";
import type { Sim } from "../../src/sim/tick";
import { level01 } from "./support/houseData";
import { playRestraint, sendEveryFighter } from "./support/restraintGame";

const RUN_TICKS = 9000;
const ENEMY = 1;
const RUSH_TICK = 1000;
const MAX_SAME_ORDER = 3;
const MAX_ATTACK_ORDERS = 8;

/** Wyrms off: the subject is the AI after contact, and a walking rush through wyrm country dies on seed luck. The passive run on the shipped level, wyrms on, is in enemy-ai-spends-meridian and enemy-ai-spends-tessarine. */
function play(factions: string[]): Sim {
  const scripts = [{ tick: RUSH_TICK, act: sendEveryFighter }];
  return playRestraint(factions, 5, { ticks: RUN_TICKS, scripts, wyrms: false }).sim;
}

function commandsOfType(sim: Sim, type: string): Sim["generatedLog"] {
  return sim.generatedLog.filter((entry) => entry.command.type === type);
}

function isAimedAtPlayer(entry: Sim["generatedLog"][number]): boolean {
  const { command } = entry;
  if (command.type !== "attackMove") return false;
  const away = (from: { x: number; y: number }): number =>
    Math.max(Math.abs(command.x - from.x), Math.abs(command.y - from.y));
  return away(level01.playerStart) < away(level01.enemy.start);
}

describe.each([
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
])("level-01 with a %s player against a %s enemy, past the first wave", (...factions) => {
  const sim = play(factions);

  it("trains units and launches an attack wave", () => {
    expect(commandsOfType(sim, "queueUnit").length).toBeGreaterThanOrEqual(1);
    const attacks = commandsOfType(sim, "attackMove").filter(isAimedAtPlayer);
    expect(attacks.length).toBeGreaterThanOrEqual(1);
    expect(attacks[0].tick).toBeGreaterThan(6000);
    const [first] = attacks.map(({ command }) => (command.type === "attackMove" ? command : null));
    expect(first?.unitIds.length).toBeGreaterThanOrEqual(2);
  });

  it("never sends one unit to the same point over and over", () => {
    const sent = new Map<string, number>();
    for (const { command } of commandsOfType(sim, "attackMove")) {
      if (command.type !== "attackMove") continue;
      for (const id of command.unitIds) {
        const key = `${String(id)}@${String(command.x)},${String(command.y)}`;
        sent.set(key, (sent.get(key) ?? 0) + 1);
      }
    }
    expect(commandsOfType(sim, "attackMove").length).toBeLessThanOrEqual(MAX_ATTACK_ORDERS);
    expect(Math.max(0, ...sent.values())).toBeLessThanOrEqual(MAX_SAME_ORDER);
  });

  it("holds no paid-for structure that has nowhere to stand", () => {
    const stuck = sim.world.production.items.filter(
      (item) => item.player === ENEMY && item.producerId === STRUCTURE_QUEUE && item.ready,
    );
    expect(stuck).toEqual([]);
  });
});
