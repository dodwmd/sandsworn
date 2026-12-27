import { expect, it } from "vitest";
import { buildColumn } from "../unit/support/column";
import { buildSkirmish } from "./combatScenario";
import { buildScenario, queryNeighbours, routeAll, vibrateAll } from "./scenario";
import { formatTiming, measure } from "./timing";

const QUERY_RADIUS_TILES = 6;
const ITERATIONS = 30;
const COLUMN_TICKS = 100;
const COLUMN_BUDGET_MS = 25;
const COMBAT_BUDGET_MS = 25;

function columnTick(): () => void {
  const sim = buildColumn();
  return () => {
    sim.step();
  };
}

function combatTick(): () => void {
  const sim = buildSkirmish();
  return () => {
    sim.step();
  };
}

it("reports ms per operation for 300 units on a 96x96 grid", () => {
  const scenario = buildScenario({ seed: 1 });
  const timings = [
    measure("spatial hash rebuild + radius query, 300 units", ITERATIONS, () => {
      queryNeighbours(scenario, QUERY_RADIUS_TILES);
    }),
    measure("findPath, 300 units across the map", ITERATIONS, () => {
      routeAll(scenario);
    }),
    measure("vibration emit + decay, 300 sources", ITERATIONS, () => {
      vibrateAll(scenario);
    }),
    measure("sim tick, 1000-unit single-file column", COLUMN_TICKS, columnTick()),
    measure("sim tick, 300 units in combat", COLUMN_TICKS, combatTick()),
  ];
  process.stdout.write(`\n${timings.map(formatTiming).join("")}\n`);
  expect(timings[timings.length - 2].meanMs).toBeLessThan(COLUMN_BUDGET_MS);
  expect(timings[timings.length - 1].meanMs).toBeLessThan(COMBAT_BUDGET_MS);
  expect(timings.every(({ meanMs }) => Number.isFinite(meanMs))).toBe(true);
});
