import { describe, expect, it } from "vitest";
import { createSimFromInit } from "../../src/worker/simFactory";

const ENEMY_SEAT = 1;
const TICKS = 1500;

function enemyRejections(factions: string[]): string[] {
  const sim = createSimFromInit({ type: "init", level: "level-01", factions, seed: 42 });
  const rejected: string[] = [];
  for (let tick = 0; tick < TICKS; tick++) {
    for (const event of sim.step()) {
      if (event.type === "commandRejected" && event.player === ENEMY_SEAT) {
        rejected.push(`${String(tick)}:${event.reason}`);
      }
    }
  }
  return rejected;
}

describe("level-01 enemy AI", () => {
  it.each([
    ["meridian", "tessarine"],
    ["tessarine", "meridian"],
  ])("has no command rejected for a %s player against %s", (player, enemy) => {
    expect(enemyRejections([player, enemy])).toEqual([]);
  });
});
