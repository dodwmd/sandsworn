import { describe, expect, it } from "vitest";
import { COLUMN, buildColumn } from "./support/column";

const TICKS = 100;
const TEST_TIMEOUT_MS = 60000;
const VISITS_PER_UNIT = 8;

function mostVisitsInATick(): number {
  const sim = buildColumn();
  const { paths } = sim.world;
  const original = paths.exhausted.bind(paths);
  let calls = 0;
  paths.exhausted = (id: number): boolean => {
    calls++;
    return original(id);
  };
  let most = 0;
  for (let tick = 0; tick < TICKS; tick++) {
    calls = 0;
    sim.step();
    most = Math.max(most, calls);
  }
  return most;
}

describe("a long single-file column", () => {
  it(
    "visits chain nodes in a number linear in the column length",
    () => {
      expect(mostVisitsInATick()).toBeLessThan(VISITS_PER_UNIT * COLUMN);
    },
    TEST_TIMEOUT_MS,
  );
});
