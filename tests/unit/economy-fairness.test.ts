import { describe, expect, it } from "vitest";
import { gapQueue, longestWithoutUnloading } from "./helpers/crowdFixture";

const TICKS = 8000;
const BOUND = 1500;

describe("a queue at a one-tile gap serves every harvester", () => {
  it.each([8, 14, 20])(
    "%i harvesters at speed 80 each unload at least once in every 1500 ticks",
    (count) => {
      const { sim, ids } = gapQueue(count, 80);
      expect(longestWithoutUnloading(sim, ids, TICKS)).toBeLessThanOrEqual(BOUND);
    },
  );
});
