import { expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { buildColumn } from "../unit/support/column";
import { buildFullContact, buildSkirmish } from "./combatScenario";
import { buildScenario, queryNeighbours, routeAll, vibrateAll } from "./scenario";
import { formatTiming, measure } from "./timing";

const QUERY_RADIUS_TILES = 6;
const ITERATIONS = 30;
const COLUMN_TICKS = 100;
const TICK_BUDGET_MS = 25;
const FULL_CONTACT_TICK_BUDGET_MS = 50;
const FULL_CONTACT_ARMY = 150;
const FULL_CONTACT_LARGE_ARMY = 500;

function stepper(sim: Sim): () => void {
  return () => {
    sim.step();
  };
}

it("reports ms per operation for 300 units on a 96x96 grid", () => {
  const scenario = buildScenario({ seed: 1 });
  const column = measure(
    "sim tick, 1000-unit single-file column",
    COLUMN_TICKS,
    stepper(buildColumn()),
  );
  const combat = measure("sim tick, 300 units in combat", COLUMN_TICKS, stepper(buildSkirmish()));
  const contact = measure(
    "sim tick, 300 units, full contact, all firing",
    COLUMN_TICKS,
    stepper(buildFullContact(FULL_CONTACT_ARMY)),
  );
  const crowd = measure(
    "sim tick, 1000 units, full contact, all firing",
    COLUMN_TICKS,
    stepper(buildFullContact(FULL_CONTACT_LARGE_ARMY)),
  );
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
    column,
    combat,
    contact,
    crowd,
  ];
  process.stdout.write(`\n${timings.map(formatTiming).join("")}\n`);
  expect(column.meanMs).toBeLessThan(TICK_BUDGET_MS);
  expect(combat.meanMs).toBeLessThan(TICK_BUDGET_MS);
  expect(contact.meanMs).toBeLessThan(FULL_CONTACT_TICK_BUDGET_MS);
  expect(crowd.meanMs).toBeLessThan(FULL_CONTACT_TICK_BUDGET_MS);
  expect(timings.every(({ meanMs }) => Number.isFinite(meanMs))).toBe(true);
});
