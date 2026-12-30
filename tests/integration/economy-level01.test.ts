import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { buildHud } from "../../src/worker/hudRecord";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = {
  ...withoutWyrms(requireLevel(data, "level-01")),
  startingUnits: { player: [], enemy: [] },
};
const [{ x: FIELD_X, y: FIELD_Y }] = level.glintFields;
const CAPACITY = data.units.get("harvester")?.harvest?.capacity ?? 0;
const CREDITS_PER_UNIT = data.structures.get("refinery")?.refine?.creditsPerUnit ?? 0;
const REFINERY = { x: 22, y: 76 };
const SPAWNS = [
  { x: 18, y: 78 },
  { x: 18, y: 82 },
  { x: 20, y: 78 },
  { x: 20, y: 82 },
];

interface Scene {
  sim: Sim;
  ids: number[];
  startSupplies: number;
  startGlint: number;
}

function totalGlint(sim: Sim): number {
  return sim.world.grid.glints.reduce((sum, amount) => sum + amount, 0);
}

function scene(harvesters: number): Scene {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 42 },
    level,
  );
  spawnShipped(sim, defs, "refinery", { owner: 0, x: REFINERY.x, y: REFINERY.y });
  const ids = SPAWNS.slice(0, harvesters).map((at) =>
    spawnShipped(sim, defs, "harvester", { owner: 0, ...at }),
  );
  sim.submit({ type: "harvest", unitIds: ids, x: FIELD_X, y: FIELD_Y }, 0);
  return {
    sim,
    ids,
    startSupplies: sim.world.players[0].supplies,
    startGlint: totalGlint(sim),
  };
}

function deliveriesPerHarvester(setup: Scene, ticks: number): number[] {
  const { sim, ids } = setup;
  const { store } = sim.world;
  const counts = ids.map(() => 0);
  for (let tick = 0; tick < ticks; tick++) {
    const unloading = ids.map((id) => store.state[id] === HarvestState.Unloading);
    sim.step();
    ids.forEach((id, index) => {
      if (unloading[index] && store.cargo[id] === 0) counts[index]++;
    });
  }
  return counts;
}

function run(harvesters: number, ticks: number): { setup: Scene; unloads: number[] } {
  const setup = scene(harvesters);
  return { setup, unloads: deliveriesPerHarvester(setup, ticks) };
}

describe("the economy on the shipped level-01 geometry", () => {
  const single = run(1, 1300);
  const pair = run(2, 1300);
  const four = run(4, 900);

  it("one harvester mines the field next to the yard, carries the load to the refinery and is paid", () => {
    expect(single.unloads).toEqual([2]);
    const { sim, startSupplies } = single.setup;
    const hud = buildHud(sim.world, 0);
    expect(hud.supplies).toBe(sim.world.players[0].supplies);
    expect(hud.supplies - hud.committed).toBe(startSupplies + 2 * CAPACITY * CREDITS_PER_UNIT);
  });

  it("two harvesters each complete at least two deliveries", () => {
    expect(pair.unloads).toHaveLength(2);
    expect(Math.min(...pair.unloads)).toBeGreaterThanOrEqual(2);
  });

  it("four harvesters each complete at least one delivery", () => {
    expect(four.unloads).toHaveLength(4);
    expect(Math.min(...four.unloads)).toBeGreaterThanOrEqual(1);
  });

  it("keeps mined glint equal to credited glint plus what the harvesters carry", () => {
    const { sim, ids, startGlint, startSupplies } = four.setup;
    const mined = startGlint - totalGlint(sim);
    const carried = ids.reduce((sum, id) => sum + sim.world.store.cargo[id], 0);
    const credited = (sim.world.players[0].supplies - startSupplies) / CREDITS_PER_UNIT;
    expect(mined).toBeGreaterThan(0);
    expect(mined).toBe(credited + carried);
  });

  const first = run(2, 500);
  const second = run(2, 500);

  it("gives the same world hash for the same inputs", () => {
    expect(hashWorld(second.setup.sim.world)).toBe(hashWorld(first.setup.sim.world));
  });
});

function partLoaded(setup: Scene): void {
  const { sim, ids } = setup;
  const { store } = sim.world;
  const ready = (): boolean =>
    ids.every((id) => store.state[id] === HarvestState.Mining && store.cargo[id] > 0);
  for (let tick = 0; tick < 600 && !ready(); tick++) sim.step();
  expect(ready()).toBe(true);
  expect(ids.every((id) => store.cargo[id] < CAPACITY)).toBe(true);
}

interface Unloaded {
  perHarvester: number[];
  credited: number;
}

function unloadAfterReturn(setup: Scene): Unloaded {
  const { sim, ids } = setup;
  const { store } = sim.world;
  const perHarvester = ids.map(() => 0);
  const done = ids.map(() => false);
  const before = sim.world.players[0].supplies;
  sim.submit({ type: "returnCargo", unitIds: ids }, 0);
  for (let tick = 0; tick < 400 && !done.every(Boolean); tick++) {
    const cargo = ids.map((id) => store.cargo[id]);
    const unloading = ids.map((id) => store.state[id] === HarvestState.Unloading);
    sim.step();
    ids.forEach((id, index) => {
      if (done[index] || !unloading[index]) return;
      perHarvester[index] += cargo[index] - store.cargo[id];
      done[index] = store.cargo[id] === 0;
    });
  }
  expect(done.every(Boolean)).toBe(true);
  return { perHarvester, credited: sim.world.players[0].supplies - before };
}

describe("returnCargo on the shipped level-01 geometry", () => {
  function loadedScene(): { setup: Scene; carried: number[] } {
    const setup = scene(3);
    partLoaded(setup);
    return { setup, carried: setup.ids.map((id) => setup.sim.world.store.cargo[id]) };
  }

  it("unloads every harvester of one command and pays exactly their cargo", () => {
    const { setup, carried } = loadedScene();
    const { perHarvester, credited } = unloadAfterReturn(setup);
    expect(perHarvester).toEqual(carried);
    expect(credited).toBe(carried.reduce((sum, cargo) => sum + cargo, 0) * CREDITS_PER_UNIT);
  });

  it("leaves each harvester idle once it has unloaded and replays to the same hash", () => {
    const run = (): Scene => {
      const { setup } = loadedScene();
      unloadAfterReturn(setup);
      for (let tick = 0; tick < 200; tick++) setup.sim.step();
      return setup;
    };
    const { sim, ids } = run();
    const { store } = sim.world;
    expect(ids.every((id) => store.cargo[id] === 0)).toBe(true);
    expect(ids.map((id) => store.state[id])).toEqual(ids.map(() => HarvestState.Idle));
    expect(ids.map((id) => store.order[id])).toEqual(ids.map(() => Order.Idle));
    expect(hashWorld(run().sim.world)).toBe(hashWorld(sim.world));
  });
});

describe("stop on a working harvester on the shipped level-01 geometry", () => {
  function stoppedMiner(): { sim: Sim; id: number; held: number[] } {
    const { sim, ids } = scene(1);
    const [id] = ids;
    const { x, y, cargo, state } = sim.world.store;
    while (state[id] !== HarvestState.Mining || cargo[id] === 0) sim.step();
    const carried = cargo[id];
    sim.submit({ type: "stop", unitIds: [id] }, 0);
    for (let tick = 0; tick < 20; tick++) sim.step();
    return { sim, id, held: [x[id], y[id], carried] };
  }

  function loadedStoppedOnTheWayHome(): { sim: Sim; id: number } {
    const { sim, ids } = scene(1);
    const [id] = ids;
    sim.world.store.cargo[id] = CAPACITY;
    sim.submit({ type: "returnCargo", unitIds: [id] }, 0);
    sim.step();
    sim.submit({ type: "stop", unitIds: [id] }, 0);
    sim.step();
    return { sim, id };
  }

  const miner = stoppedMiner();
  for (let tick = 0; tick < 1200; tick++) miner.sim.step();
  const twin = stoppedMiner();
  for (let tick = 0; tick < 300; tick++) twin.sim.step();
  const earlier = stoppedMiner();
  for (let tick = 0; tick < 300; tick++) earlier.sim.step();

  it("keeps it where it stands, with its cargo, for 1200 ticks", () => {
    const { x, y, cargo, order } = miner.sim.world.store;
    expect([x[miner.id], y[miner.id], cargo[miner.id]]).toEqual(miner.held);
    expect(order[miner.id]).toBe(Order.Hold);
  });

  it("is deterministic across two runs", () => {
    expect(hashWorld(twin.sim.world)).toBe(hashWorld(earlier.sim.world));
  });

  it("stopped on the way home with a full load, returnCargo pays exactly that load", () => {
    const { sim, id } = loadedStoppedOnTheWayHome();
    const { cargo, state } = sim.world.store;
    expect(state[id]).toBe(HarvestState.Idle);
    expect(cargo[id]).toBe(CAPACITY);
    const before = sim.world.players[0].supplies;
    sim.submit({ type: "returnCargo", unitIds: [id] }, 0);
    while (cargo[id] > 0) sim.step();
    expect(sim.world.players[0].supplies - before).toBe(CAPACITY * CREDITS_PER_UNIT);
  });
});
