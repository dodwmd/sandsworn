import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, withoutWyrms } from "./support/shippedData";
import { HARVESTER, idsOf, newSim, runUntil, settledTick } from "./support/reliefFixture";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = withoutWyrms(requireLevel(data, "level-01"));
const PLAYER = 0;
const ENEMY = 1;
const HOLDING_TICKS = 400;

function newGame(): Sim {
  return createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 42 },
    level,
  );
}

function harvestersOf(sim: Sim, owner: number): number[] {
  const { store } = sim.world;
  const harvester = defs.unit("harvester")?.index;
  return idsOf(sim, harvester ?? -1).filter((id) => store.owner[id] === owner);
}

describe("the starting harvesters of level-01", () => {
  it("wait for the player's orders and earn nothing meanwhile", () => {
    const sim = newGame();
    const own = harvestersOf(sim, PLAYER);
    const supplies = sim.world.players[PLAYER].supplies;
    for (let tick = 0; tick < HOLDING_TICKS; tick++) sim.step();
    expect(own).toHaveLength(2);
    for (const id of own) {
      expect(sim.world.store.state[id]).toBe(HarvestState.Idle);
      expect(sim.world.store.order[id]).toBe(Order.Idle);
      expect(sim.world.store.cargo[id]).toBe(0);
    }
    expect(sim.world.players[PLAYER].supplies).toBe(supplies);
  });

  it("go to work for the enemy seat, the computer player having no mouse", () => {
    const sim = newGame();
    const enemy = harvestersOf(sim, ENEMY);
    for (let tick = 0; tick < HOLDING_TICKS; tick++) sim.step();
    expect(enemy).toHaveLength(2);
    expect(enemy.map((id) => sim.world.store.state[id])).not.toContain(HarvestState.Idle);
  });

  it("start working for the player on the player's own harvest order", () => {
    const sim = newGame();
    const own = harvestersOf(sim, PLAYER);
    sim.submit({ type: "harvest", unitIds: own, x: 30, y: 72 }, PLAYER);
    sim.step();
    expect(own.map((id) => sim.world.store.state[id])).not.toContain(HarvestState.Idle);
  });
});

describe("the replacement harvester", () => {
  it("is set down idle for the player and stays idle until ordered", () => {
    const sim = newSim();
    sim.world.grid.setGlint(24, 24, 100_000);
    runUntil(sim, settledTick);
    const [harvester] = idsOf(sim, HARVESTER);
    runUntil(sim, settledTick + HOLDING_TICKS);
    expect(sim.world.store.state[harvester]).toBe(HarvestState.Idle);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
  });

  it("is put to work at once for a computer-player seat", () => {
    const sim = newSim({ isAI: true });
    sim.world.grid.setGlint(24, 24, 100_000);
    runUntil(sim, settledTick);
    const [harvester] = idsOf(sim, HARVESTER);
    expect(sim.world.store.state[harvester]).not.toBe(HarvestState.Idle);
  });
});
