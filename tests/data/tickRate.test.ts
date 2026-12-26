import { describe, expect, it } from "vitest";
import { TICKS_PER_SECOND } from "../../src/shared/tickRate";
import { SIM_STEP_MS } from "../../src/worker/stepLoop";
import levelData from "../../src/data/levels/level-01.json";

describe("tick rate", () => {
  it("is 20 ticks per second", () => {
    expect(TICKS_PER_SECOND).toBe(20);
  });

  it("derives the worker step from the tick rate", () => {
    expect(SIM_STEP_MS * TICKS_PER_SECOND).toBe(1000);
  });

  it("makes every level-01 wave tick a whole number of seconds", () => {
    for (const wave of levelData.enemy.waves) expect(wave.tick % TICKS_PER_SECOND).toBe(0);
  });
});
