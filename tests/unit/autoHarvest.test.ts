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
const ENEMY_HOME = { x: 80, y: 16 };
const ENEMY_DECOY = { x: 90, y: 18 };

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

describe("auto-harvest of the computer player's seat only", () => {
  it("puts an idle enemy harvester to work at the next poll, not before", () => {
    const sim = newSim();
    const id = harvesterFor(sim, ENEMY, ENEMY_HOME);
    sim.step();
    expect(sim.world.store.state[id]).toBe(HarvestState.Idle);
    stepUntilPoll(sim);
    expect(sim.world.store.state[id]).toBe(HarvestState.ToGlint);
  });

  it("never starts the player's idle harvester, however long it waits", () => {
    const sim = newSim();
    const id = harvesterFor(sim, PLAYER);
    for (let poll = 0; poll < 5; poll++) stepUntilPoll(sim);
    expect(sim.world.store.state[id]).toBe(HarvestState.Idle);
    expect(sim.world.store.order[id]).toBe(Order.Idle);
  });

  it("searches for glint from the enemy harvester's own tile", () => {
    const sim = newSim();
    sim.world.grid.glints.fill(0);
    sim.world.grid.setGlint(ENEMY_HOME.x + 2, ENEMY_HOME.y, 100);
    sim.world.grid.setGlint(ENEMY_DECOY.x, ENEMY_DECOY.y, 100);
    const id = harvesterFor(sim, ENEMY, ENEMY_HOME);
    stepUntilPoll(sim);
    const { destX, destY } = sim.world.store;
    expect([destX[id], destY[id]]).toEqual([ENEMY_HOME.x + 2, ENEMY_HOME.y]);
  });

  it("does not take over an enemy harvester that has a move order", () => {
    const sim = newSim();
    const id = harvesterFor(sim, ENEMY, ENEMY_HOME);
    sim.world.store.order[id] = Order.Move;
    stepUntilPoll(sim);
    expect(sim.world.store.state[id]).toBe(HarvestState.Idle);
  });

  it("does not start an enemy harvester a lifter carries", () => {
    const sim = newSim();
    const id = harvesterFor(sim, ENEMY, ENEMY_HOME);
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

  it("a harvest order puts a held harvester back to work", () => {
    const sim = newSim();
    const [id] = stoppedTogether(sim, "stop");
    sim.submit({ type: "harvest", unitIds: [id], x: HOME.x, y: HOME.y }, PLAYER);
    sim.step();
    expect(sim.world.store.order[id]).not.toBe(Order.Hold);
    for (let tick = 0; tick < 60; tick++) sim.step();
    expect(sim.world.store.state[id]).not.toBe(HarvestState.Idle);
  });

  it("a returnCargo order frees a held harvester, which unloads and then idles", () => {
    const sim = newSim();
    const [id] = stoppedTogether(sim, "stop");
    sim.submit({ type: "returnCargo", unitIds: [id] }, PLAYER);
    sim.step();
    expect(sim.world.store.order[id]).not.toBe(Order.Hold);
    expect(sim.world.store.state[id]).toBe(HarvestState.ToRefinery);
    for (let tick = 0; tick < 200; tick++) sim.step();
    expect(sim.world.store.state[id]).toBe(HarvestState.Idle);
    expect(sim.world.store.order[id]).toBe(Order.Idle);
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

  it("starts an enemy harvester built after another was stopped, and not a player's", () => {
    const sim = newSim();
    sim.submit({ type: "stop", unitIds: [harvesterFor(sim, PLAYER)] }, PLAYER);
    const mine = harvesterFor(sim, PLAYER, { x: HOME.x, y: HOME.y + 4 });
    const theirs = harvesterFor(sim, ENEMY, ENEMY_HOME);
    stepUntilPoll(sim);
    expect(sim.world.store.state[mine]).toBe(HarvestState.Idle);
    expect(sim.world.store.state[theirs]).toBe(HarvestState.ToGlint);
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
