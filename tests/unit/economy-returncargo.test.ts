import { describe, expect, it } from "vitest";
import type { Command } from "../../src/sim/commands";
import { HarvestState } from "../../src/sim/harvestState";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  REFINERY_DEF,
  TANK_DEF,
  UNLOAD_RATE,
  cargoOf,
  makeEconomySim,
  order,
  runTicks,
  scene,
  spawnAt,
  stateOf,
  suppliesOf,
  type Scene,
} from "./helpers/economyFixture";

const returnCargo = (unitIds: number[]): Command => ({ type: "returnCargo", unitIds });

function rejections(sim: Sim): string[] {
  return sim.step().flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
}

function miningWithPartialLoad(): Scene {
  const made = scene();
  order(made.sim, [made.harvester]);
  for (let i = 0; i < 200 && cargoOf(made.sim, made.harvester) < 10; i++) made.sim.step();
  expect(stateOf(made.sim, made.harvester)).toBe(HarvestState.Mining);
  return made;
}

describe("returnCargo", () => {
  it("sends a part-loaded miner to the refinery to unload now", () => {
    const { sim, harvester } = miningWithPartialLoad();
    const carried = cargoOf(sim, harvester);
    expect(carried).toBeLessThan(CAPACITY);
    const before = suppliesOf(sim);
    sim.submit(returnCargo([harvester]), 0);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    for (let i = 0; i < 100 && stateOf(sim, harvester) !== HarvestState.Unloading; i++) sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Unloading);
    runTicks(sim, Math.ceil(carried / UNLOAD_RATE) + 1);
    expect(cargoOf(sim, harvester)).toBe(0);
    expect(suppliesOf(sim)).toBe(before + carried * CREDITS_PER_UNIT);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
  });

  it("docks an empty harvester and resumes under the normal rules", () => {
    const { sim, harvester } = scene();
    sim.submit(returnCargo([harvester]), 0);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    runTicks(sim, 60);
    expect(stateOf(sim, harvester)).not.toBe(HarvestState.ToRefinery);
    expect(stateOf(sim, harvester)).not.toBe(HarvestState.Idle);
  });

  it("leaves a harvester that is already unloading to finish", () => {
    const { sim, harvester } = scene();
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    for (let i = 0; i < 200 && stateOf(sim, harvester) !== HarvestState.Unloading; i++) sim.step();
    const unloading = cargoOf(sim, harvester);
    sim.submit(returnCargo([harvester]), 0);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Unloading);
    expect(cargoOf(sim, harvester)).toBe(unloading - UNLOAD_RATE);
  });

  it("rejects the whole command with noRefinery when the seat has none", () => {
    const sim = makeEconomySim();
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    spawnAt(sim, REFINERY_DEF, 1, [10, 2]);
    sim.submit(returnCargo([harvester]), 0);
    expect(rejections(sim)).toEqual(["noRefinery"]);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("rejects a non-harvester with notHarvester and changes nothing", () => {
    const { sim, harvester } = scene();
    const tank = spawnAt(sim, TANK_DEF, 0, [3, 3]);
    sim.submit(returnCargo([harvester, tank]), 0);
    expect(rejections(sim)).toEqual(["notHarvester"]);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("reports notHarvester before noRefinery for a seat with no refinery", () => {
    const sim = makeEconomySim();
    const tank = spawnAt(sim, TANK_DEF, 0, [3, 3]);
    sim.submit(returnCargo([tank]), 0);
    expect(rejections(sim)).toEqual(["notHarvester"]);
  });

  it("rejects another seat's harvester with wrongOwner", () => {
    const { sim } = scene();
    const rival = spawnAt(sim, HARVESTER_DEF, 1, [18, 18]);
    sim.submit(returnCargo([rival]), 0);
    expect(rejections(sim)).toEqual(["wrongOwner"]);
  });

  it("rejects an unknown unit and an empty list", () => {
    const { sim } = scene();
    sim.submit(returnCargo([999]), 0);
    sim.submit(returnCargo([]), 0);
    expect(rejections(sim)).toEqual(["unknownUnit", "malformedCommand"]);
  });

  it("replays its command log to the same world hash", () => {
    const live = miningWithPartialLoad();
    live.sim.submit(returnCargo([live.harvester]), 0);
    runTicks(live.sim, 80);
    const replay = scene();
    for (let tick = 0; tick < live.sim.world.tick; tick++) {
      for (const entry of live.sim.log.filter((logged) => logged.tick === tick)) {
        replay.sim.submit(entry.command, entry.player);
      }
      replay.sim.step();
    }
    expect(live.sim.log.map((entry) => entry.command.type)).toContain("returnCargo");
    expect(hashWorld(replay.sim.world)).toBe(hashWorld(live.sim.world));
  });
});
