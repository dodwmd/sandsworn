import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { POLL_TICKS } from "../../src/sim/harvestGiveUp";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "./support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = {
  ...withoutWyrms(requireLevel(data, "level-01")),
  startingUnits: { player: [], enemy: [] },
};
const PLAYER = 0;
const ENEMY = 1;
const HOME = { x: 16, y: 78 };
const DECOY = { x: 6, y: 76 };
const ENEMY_HOME = { x: 80, y: 16 };

function newSim(): Sim {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 1 },
    level,
  );
  sim.step();
  return sim;
}

function harvesterFor(sim: Sim, owner: number, at = HOME): number {
  return spawnShipped(sim, defs, "harvester", { owner, ...at });
}

function stepUntilPoll(sim: Sim): void {
  while (sim.world.tick % POLL_TICKS !== 0) sim.step();
  sim.step();
}

describe("auto-harvest of every seat", () => {
  it("puts an idle harvester to work at the next poll, not before", () => {
    const sim = newSim();
    const id = harvesterFor(sim, PLAYER);
    sim.step();
    expect(sim.world.store.state[id]).toBe(HarvestState.Idle);
    stepUntilPoll(sim);
    expect(sim.world.store.state[id]).toBe(HarvestState.ToGlint);
  });

  it("searches for glint from the harvester's own tile", () => {
    const sim = newSim();
    sim.world.grid.glints.fill(0);
    sim.world.grid.setGlint(HOME.x + 2, HOME.y, 100);
    sim.world.grid.setGlint(DECOY.x, DECOY.y, 100);
    const id = harvesterFor(sim, PLAYER);
    stepUntilPoll(sim);
    const { destX, destY } = sim.world.store;
    expect([destX[id], destY[id]]).toEqual([HOME.x + 2, HOME.y]);
  });

  it("puts the AI seat's idle harvester to work by the same rule", () => {
    const sim = newSim();
    const id = harvesterFor(sim, ENEMY, ENEMY_HOME);
    stepUntilPoll(sim);
    expect(sim.world.store.state[id]).toBe(HarvestState.ToGlint);
  });

  it("does not take over a harvester that has a move order", () => {
    const sim = newSim();
    const id = harvesterFor(sim, PLAYER);
    sim.world.store.order[id] = Order.Move;
    stepUntilPoll(sim);
    expect(sim.world.store.state[id]).toBe(HarvestState.Idle);
  });

  it("does not start a harvester a lifter carries", () => {
    const sim = newSim();
    const id = harvesterFor(sim, PLAYER);
    sim.world.store.carriedBy[id] = 0;
    stepUntilPoll(sim);
    expect(sim.world.store.state[id]).toBe(HarvestState.Idle);
  });

  it("restarts a harvester after a stop order, the rule the owner is asked to confirm", () => {
    const sim = newSim();
    const id = harvesterFor(sim, PLAYER);
    stepUntilPoll(sim);
    sim.submit({ type: "stop", unitIds: [id] }, PLAYER);
    sim.step();
    expect(sim.world.store.state[id]).toBe(HarvestState.Idle);
    stepUntilPoll(sim);
    expect(sim.world.store.state[id]).not.toBe(HarvestState.Idle);
  });
});
