import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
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

  function stoppedTogether(sim: Sim, type: "stop" | "holdPosition"): number[] {
    const ids = [
      harvesterFor(sim, PLAYER),
      harvesterFor(sim, PLAYER, { x: HOME.x, y: HOME.y + 2 }),
    ];
    sim.submit({ type, unitIds: ids }, PLAYER);
    sim.step();
    return ids;
  }

  it.each(["stop", "holdPosition"] as const)(
    "%s keeps every harvester it names on hold and still",
    (type) => {
      const sim = newSim();
      const ids = stoppedTogether(sim, type);
      const { x, y, order, state } = sim.world.store;
      const placed = ids.map((id) => [x[id], y[id]]);
      for (let tick = 0; tick < 100; tick++) sim.step();
      expect(ids.map((id) => [x[id], y[id]])).toEqual(placed);
      expect(ids.map((id) => order[id])).toEqual([Order.Hold, Order.Hold]);
      expect(ids.map((id) => state[id])).toEqual([HarvestState.Idle, HarvestState.Idle]);
    },
  );

  it.each([
    ["harvest", { type: "harvest", x: HOME.x, y: HOME.y }],
    ["returnCargo", { type: "returnCargo" }],
  ] as const)("a %s order puts a held harvester back to work", (_name, order) => {
    const sim = newSim();
    const [id] = stoppedTogether(sim, "stop");
    sim.submit({ ...order, unitIds: [id] }, PLAYER);
    sim.step();
    expect(sim.world.store.order[id]).not.toBe(Order.Hold);
    for (let tick = 0; tick < 60; tick++) sim.step();
    expect(sim.world.store.state[id]).not.toBe(HarvestState.Idle);
  });

  it.each([
    ["move", { type: "move", x: HOME.x + 3, y: HOME.y }, Order.Move],
    ["attackMove", { type: "attackMove", x: HOME.x + 3, y: HOME.y }, Order.AttackMove],
  ] as const)("a %s order releases a held harvester", (_name, order, expected) => {
    const sim = newSim();
    const [id] = stoppedTogether(sim, "stop");
    sim.submit({ ...order, unitIds: [id] }, PLAYER);
    sim.step();
    expect(sim.world.store.order[id]).toBe(expected);
  });

  it("an attack order releases a held harvester", () => {
    const sim = newSim();
    const [id] = stoppedTogether(sim, "stop");
    const target = harvesterFor(sim, ENEMY, ENEMY_HOME);
    sim.submit({ type: "attack", unitIds: [id], targetId: target }, PLAYER);
    sim.step();
    expect(sim.world.store.order[id]).toBe(Order.Attack);
  });

  it("holds only the stopped harvester and leaves the AI seat's harvester working", () => {
    const sim = newSim();
    const mine = harvesterFor(sim, PLAYER);
    const theirs = harvesterFor(sim, ENEMY, ENEMY_HOME);
    sim.submit({ type: "stop", unitIds: [mine] }, PLAYER);
    stepUntilPoll(sim);
    stepUntilPoll(sim);
    expect(sim.world.store.state[mine]).toBe(HarvestState.Idle);
    expect(sim.world.store.state[theirs]).not.toBe(HarvestState.Idle);
  });

  it("starts a harvester built after another was stopped", () => {
    const sim = newSim();
    sim.submit({ type: "stop", unitIds: [harvesterFor(sim, PLAYER)] }, PLAYER);
    const fresh = harvesterFor(sim, PLAYER, { x: HOME.x, y: HOME.y + 4 });
    stepUntilPoll(sim);
    expect(sim.world.store.state[fresh]).toBe(HarvestState.ToGlint);
  });

  it("hashes the order of a held harvester", () => {
    const held = newSim();
    const released = newSim();
    const [heldId] = stoppedTogether(held, "stop");
    const [releasedId] = stoppedTogether(released, "stop");
    expect(hashWorld(held.world)).toBe(hashWorld(released.world));
    released.world.store.order[releasedId] = Order.Idle;
    expect(heldId).toBe(releasedId);
    expect(hashWorld(held.world)).not.toBe(hashWorld(released.world));
  });
});
