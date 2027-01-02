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

function expectRejectedChangesNothing(build: (scene: Scene) => Command): void {
  const tried = workingScene();
  const control = workingScene();
  tried.sim.submit(build(tried), 0);
  const events = tried.sim.step();
  control.sim.step();
  expect(events.some((event) => event.type === "commandRejected")).toBe(true);
  for (let tick = 0; tick < LATER_TICKS; tick++) {
    if (tick % CHECK_EVERY === 0)
      expect(hashWorld(tried.sim.world)).toBe(hashWorld(control.sim.world));
    tried.sim.step();
    control.sim.step();
  }
  expect(hashWorld(tried.sim.world)).toBe(hashWorld(control.sim.world));
  expect(tried.sim.log).toEqual(control.sim.log);
}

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

  it("leaves a harvester mining when another unit is named with it", () => {
    expectRejectedChangesNothing(({ harvesters, walker }) => ({
      type: "attackMove",
      unitIds: [walker, ...harvesters],
      x: 20,
      y: 60,
      queued: true,
    }));
  });
});
