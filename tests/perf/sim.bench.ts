import { expect, it } from "vitest";
import { buildScenario, queryNeighbours, routeAll, vibrateAll } from "./scenario";
import { formatTiming, measure } from "./timing";

const QUERY_RADIUS_TILES = 6;
const ITERATIONS = 30;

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
  ];
  process.stdout.write(`\n${timings.map(formatTiming).join("")}\n`);
  expect(timings.every(({ meanMs }) => Number.isFinite(meanMs))).toBe(true);
});
