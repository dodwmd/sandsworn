import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { Command } from "../../src/sim/commands";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { sendHarvestersToWork } from "./support/harvestOrders";
import { requireLevel, spawnShipped, withoutWyrms } from "./support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = withoutWyrms(requireLevel(data, "level-01"));
const WORKING_TICKS = 40;
const LATER_TICKS = 40;
const CHECK_EVERY = 10;

interface Scene {
  readonly sim: Sim;
  readonly harvesters: number[];
  readonly walker: number;
}

function workingScene(): Scene {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 1 },
    level,
  );
  sim.step();
  const harvesters = sendHarvestersToWork(sim, level, defs, 0);
  const walker = spawnShipped(sim, defs, "infantry", { owner: 0, x: 20, y: 70 });
  for (let tick = 0; tick < WORKING_TICKS; tick++) sim.step();
  return { sim, harvesters, walker };
}

function expectSameAsControl(
  build: (scene: Scene) => Command,
  controlBuild: (scene: Scene) => Command | undefined,
  rejected: boolean,
): void {
  const tried = workingScene();
  const control = workingScene();
  tried.sim.submit(build(tried), 0);
  const events = tried.sim.step();
  const controlCommand = controlBuild(control);
  if (controlCommand) control.sim.submit(controlCommand, 0);
  control.sim.step();
  expect(events.some((event) => event.type === "commandRejected")).toBe(rejected);
  for (let tick = 0; tick < LATER_TICKS; tick++) {
    if (tick % CHECK_EVERY === 0)
      expect(hashWorld(tried.sim.world)).toBe(hashWorld(control.sim.world));
    tried.sim.step();
    control.sim.step();
  }
  expect(hashWorld(tried.sim.world)).toBe(hashWorld(control.sim.world));
  expect(tried.sim.log).toEqual(control.sim.log);
}

const expectRejectedChangesNothing = (build: (scene: Scene) => Command): void => {
  expectSameAsControl(build, () => undefined, true);
};

describe("a rejected queued command changes nothing", () => {
  it("leaves working harvesters mining", () => {
    expectRejectedChangesNothing(({ harvesters }) => ({
      type: "move",
      unitIds: harvesters,
      x: 20,
      y: 60,
      queued: true,
    }));
  });
});

describe("a filtered queued command leaves the filtered units untouched", () => {
  it("leaves a harvester mining when a trooper is named with it", () => {
    const order = (unitIds: number[]): Command => ({
      type: "attackMove",
      unitIds,
      x: 20,
      y: 60,
      queued: true,
    });
    expectSameAsControl(
      ({ harvesters, walker }) => order([walker, ...harvesters]),
      ({ walker }) => order([walker]),
      false,
    );
  });
});
