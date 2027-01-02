import { expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { buildColumn, buildJammedColumn } from "../unit/support/column";
import { buildIdleHarvesters } from "./economyScenario";
import { buildIdleDefenders } from "./idleDefenceScenario";
import { buildFullContact, buildSkirmish } from "./combatScenario";
import { buildScenario, queryNeighbours, routeAll, vibrateAll } from "./scenario";
import { buildShoveLanes } from "../unit/support/shoveLanes";
import { buildBlobToEnclosedGoal, buildSpacedUnitsToEnclosedGoal } from "./shoveScenario";
import { formatTiming, measure } from "./timing";

const QUERY_RADIUS_TILES = 6;
const ITERATIONS = 30;
const COLUMN_TICKS = 100;
const TICK_BUDGET_MS = 25;
const FULL_CONTACT_TICK_BUDGET_MS = 50;
const FULL_CONTACT_ARMY = 150;
const FULL_CONTACT_LARGE_ARMY = 500;
const JAM_SETTLE_TICKS = 100;
const JAM_TICK_BUDGET_MS = 8;
const LANES_TICKS = 20;
const IDLE_DEFENDERS = 300;
const IDLE_HARVESTERS = 200;
const IDLE_HARVESTER_TICK_BUDGET_MS = 5;
const IDLE_HARVESTER_TICKS = 100;

function jammedColumn(): Sim {
  const sim = buildJammedColumn();
  for (let tick = 0; tick < JAM_SETTLE_TICKS; tick++) sim.step();
  return sim;
}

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
  const jam = measure(
    "sim tick, 1000 units jammed behind an idle unit",
    COLUMN_TICKS,
    stepper(jammedColumn()),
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
  const idleDefenders = measure(
    "sim tick, 300 idle tanks facing 300 enemy tanks outside their reach",
    COLUMN_TICKS,
    stepper(buildIdleDefenders(IDLE_DEFENDERS)),
  );
  const idleHarvesters = measure(
    "sim tick, 200 idle harvesters, no glint",
    IDLE_HARVESTER_TICKS,
    stepper(buildIdleHarvesters(IDLE_HARVESTERS)),
  );
  const enclosedGoal = measure(
    "sim tick, 200 spaced units, enclosed goal",
    COLUMN_TICKS,
    stepper(buildSpacedUnitsToEnclosedGoal()),
  );
  const blob = measure(
    "sim tick, 200 ordered inside an idle blob, enclosed goal",
    COLUMN_TICKS,
    stepper(buildBlobToEnclosedGoal()),
  );
  const lanes = measure(
    "sim tick, 16 movers shoving through idle friends",
    LANES_TICKS,
    stepper(buildShoveLanes()),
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
    jam,
    combat,
    contact,
    crowd,
    idleDefenders,
    idleHarvesters,
    enclosedGoal,
    blob,
    lanes,
  ];
  process.stdout.write(`\n${timings.map(formatTiming).join("")}\n`);
  expect(column.meanMs).toBeLessThan(TICK_BUDGET_MS);
  expect(jam.meanMs).toBeLessThan(JAM_TICK_BUDGET_MS);
  expect(combat.meanMs).toBeLessThan(TICK_BUDGET_MS);
  expect(contact.meanMs).toBeLessThan(FULL_CONTACT_TICK_BUDGET_MS);
  expect(crowd.meanMs).toBeLessThan(FULL_CONTACT_TICK_BUDGET_MS);
  expect(idleDefenders.meanMs).toBeLessThan(TICK_BUDGET_MS);
  expect(idleHarvesters.meanMs).toBeLessThan(IDLE_HARVESTER_TICK_BUDGET_MS);
  expect(enclosedGoal.meanMs).toBeLessThan(TICK_BUDGET_MS);
  expect(blob.meanMs).toBeLessThan(TICK_BUDGET_MS);
  expect(lanes.meanMs).toBeLessThan(TICK_BUDGET_MS);
  expect(timings.every(({ meanMs }) => Number.isFinite(meanMs))).toBe(true);
});
