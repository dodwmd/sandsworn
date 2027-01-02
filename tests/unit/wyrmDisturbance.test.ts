import { describe, expect, it } from "vitest";
import { fromInt, toInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { installWyrmDisturbance } from "../../src/sim/wyrmDisturbance";
import type { Sim } from "../../src/sim/tick";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { wyrmFog } from "./support/wyrmFogFixture";
import { SIZE, rig, setPeak, spawnPrey, spawnWyrm } from "./support/wyrmFixture";

const TICKS = 10;
const RANGE = 4000;
const rules = { disturbanceTicks: TICKS, disturbanceRange: RANGE };

function newRig(seed = 1): ReturnType<typeof rig> {
  const built = rig(seed);
  installWyrmDisturbance(built.sim, rules);
  return built;
}

function marked(sim: Sim): number[] {
  const cells = sim.world.disturbance.cells;
  return Array.from(cells.keys()).filter((cell) => cells[cell] > 0);
}

function reported(sim: Sim): { x: number; y: number; remaining: number }[] {
  const { x, y, remaining } = buildSnapshot(sim, [], 0).message.disturbance;
  return Array.from(x, (column, i) => ({ x: column, y: y[i], remaining: remaining[i] }));
}

function cellOf(sim: Sim, id: number): number {
  const { store } = sim.world;
  return toInt(store.y[id]) * SIZE + toInt(store.x[id]);
}

describe("wyrm sand disturbance", () => {
  it("stamps the cell a hunting wyrm moves into with the full lifetime", () => {
    const { sim, vibration } = newRig();
    const id = spawnWyrm(sim, 2, 2);
    setPeak(vibration, 6, 2, 200);
    sim.step();
    expect(sim.world.disturbance.cells[cellOf(sim, id)]).toBe(TICKS);
  });

  it("stamps a roaming wyrm at half the lifetime", () => {
    const { sim } = newRig();
    spawnWyrm(sim, 6, 6);
    sim.step();
    const lifetimes = marked(sim).map((cell) => sim.world.disturbance.cells[cell]);
    expect(lifetimes).toEqual([TICKS / 2]);
  });

  it("decays by one each tick and clears cells at zero", () => {
    const { sim, vibration } = newRig();
    const id = spawnWyrm(sim, 2, 2);
    setPeak(vibration, 6, 2, 200);
    sim.step();
    const cell = cellOf(sim, id);
    sim.world.store.free(id);
    for (let left = TICKS - 1; left >= 0; left--) {
      sim.step();
      expect(sim.world.disturbance.cells[cell]).toBe(left);
    }
    expect(marked(sim)).toEqual([]);
  });

  it("stamps nothing for a wyrm that stands still", () => {
    const { sim } = newRig();
    spawnWyrm(sim, 0, 0);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) if (x + y > 0) sim.world.grid.setTerrain(x, y, "rock");
    }
    sim.step();
    expect(marked(sim)).toEqual([]);
  });

  it("never holds more cells than the map has", () => {
    const { sim } = newRig();
    spawnWyrm(sim, 5, 5);
    spawnWyrm(sim, 7, 7);
    for (let i = 0; i < 300; i++) sim.step();
    expect(sim.world.disturbance.cells).toHaveLength(SIZE * SIZE);
    expect(marked(sim).length).toBeLessThanOrEqual(SIZE * SIZE);
  });

  it("hashes the same for two runs and differently once a cell is marked", () => {
    const run = (): string => {
      const { sim } = newRig(5);
      spawnWyrm(sim, 6, 6);
      for (let i = 0; i < 40; i++) sim.step();
      return hashWorld(sim.world);
    };
    expect(run()).toBe(run());
    const { sim } = newRig();
    const before = hashWorld(sim.world);
    sim.world.disturbance.cells[3] = 2;
    expect(hashWorld(sim.world)).not.toBe(before);
  });
});

describe("wyrm disturbance per player", () => {
  function markedFixture(): Sim {
    const { sim } = newRig();
    sim.world.disturbance.cells[5 * SIZE + 5] = 7;
    return sim;
  }

  it("reports nothing to a player with no unit near the mark", () => {
    const sim = markedFixture();
    spawnPrey(sim, 0, 0);
    expect(reported(sim)).toEqual([]);
  });

  it("reports a mark exactly at the range and not a hair beyond it", () => {
    const sim = markedFixture();
    const prey = spawnPrey(sim, 5, 1);
    expect(reported(sim)).toEqual([{ x: 5, y: 5, remaining: 7 }]);
    sim.world.store.y[prey] = fromInt(1) - 1;
    expect(reported(sim)).toEqual([]);
  });

  it("never reports a mark near only another player's unit", () => {
    const sim = markedFixture();
    const prey = spawnPrey(sim, 5, 5);
    sim.world.store.owner[prey] = 1;
    expect(reported(sim)).toEqual([]);
  });

  it("reports a mark inside current fog vision even beyond the range", () => {
    const { sim, add } = wyrmFog();
    installWyrmDisturbance(sim, { disturbanceTicks: TICKS, disturbanceRange: 1000 });
    add("scout", 0, 10, 10);
    sim.world.disturbance.cells[10 * 40 + 12] = 3;
    sim.world.disturbance.cells[10 * 40 + 20] = 3;
    sim.step();
    const { x, remaining } = buildSnapshot(sim, [], 0).message.disturbance;
    expect(Array.from(x)).toEqual([12]);
    expect(Array.from(remaining)).toEqual([2]);
  });
});
