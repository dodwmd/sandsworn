import { describe, expect, it } from "vitest";
import { fromInt, toInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { installWyrmDisturbance } from "../../src/sim/wyrmDisturbance";
import type { Sim } from "../../src/sim/tick";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { wyrmFog } from "./support/wyrmFogFixture";
import { SIZE, rig, setPeak, spawnHut, spawnPrey, spawnWyrm } from "./support/wyrmFixture";

const TICKS = 10;
const RANGE = 4000;
const CELL = 4;
const PER_ROW = SIZE / CELL;
const rules = { disturbanceTicks: TICKS, disturbanceRange: RANGE, disturbanceCellSize: CELL };

function newRig(seed = 1): ReturnType<typeof rig> {
  const built = rig(seed);
  installWyrmDisturbance(built.sim, rules);
  return built;
}

function cellIndex(x: number, y: number): number {
  return Math.floor(y / CELL) * PER_ROW + Math.floor(x / CELL);
}

function marked(sim: Sim): number[] {
  const cells = sim.world.disturbance.cells;
  return Array.from(cells.keys()).filter((cell) => cells[cell] > 0);
}

interface Reported {
  x: number;
  y: number;
  remaining: number;
}

function reported(sim: Sim, player = 0): Reported[] {
  const { x, y, remaining } = buildSnapshot(sim, [], player).message.disturbance;
  return Array.from(x, (column, i) => ({ x: column, y: y[i], remaining: remaining[i] }));
}

function cellAtWyrm(sim: Sim, id: number): number {
  const { store } = sim.world;
  return cellIndex(toInt(store.x[id]), toInt(store.y[id]));
}

describe("wyrm sand disturbance", () => {
  it("stamps the coarse cell a hunting wyrm moves into with the full lifetime", () => {
    const { sim, vibration } = newRig();
    const id = spawnWyrm(sim, 2, 2);
    setPeak(vibration, 6, 2, 200);
    sim.step();
    expect(sim.world.disturbance.cells[cellAtWyrm(sim, id)]).toBe(TICKS);
  });

  it("stamps a roaming wyrm with the same lifetime, so the mark does not tell the mode", () => {
    const { sim } = newRig();
    spawnWyrm(sim, 6, 6);
    sim.step();
    const lifetimes = marked(sim).map((cell) => sim.world.disturbance.cells[cell]);
    expect(lifetimes).toEqual([TICKS]);
  });

  it("decays by one each tick and clears cells at zero", () => {
    const { sim, vibration } = newRig();
    const id = spawnWyrm(sim, 2, 2);
    setPeak(vibration, 6, 2, 200);
    sim.step();
    const cell = cellAtWyrm(sim, id);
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

  it("holds one cell per coarse cell and never grows", () => {
    const { sim } = newRig();
    spawnWyrm(sim, 5, 5);
    spawnWyrm(sim, 7, 7);
    for (let i = 0; i < 300; i++) sim.step();
    expect(sim.world.disturbance.cells).toHaveLength(PER_ROW * PER_ROW);
  });

  it("rounds a map that is not a multiple of the cell size up to whole cells", () => {
    const { sim } = rig();
    installWyrmDisturbance(sim, { ...rules, disturbanceCellSize: 5 });
    expect(sim.world.disturbance.cells).toHaveLength(3 * 3);
  });

  it("collects no marks and keeps no notes when the disturbance installer is absent", () => {
    const { sim } = rig();
    spawnWyrm(sim, 6, 6);
    for (let i = 0; i < 20; i++) sim.step();
    expect(marked(sim)).toEqual([]);
    expect(sim.world.disturbance.pendingCount).toBe(0);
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
    sim.world.disturbance.cells[cellIndex(5, 5)] = 7;
    return sim;
  }

  it("reports nothing to a player with no unit near the mark", () => {
    const sim = markedFixture();
    spawnPrey(sim, 0, 0);
    expect(reported(sim)).toEqual([]);
  });

  it("reports a mark exactly at the range of its cell centre and not a hair beyond it", () => {
    const sim = markedFixture();
    const prey = spawnPrey(sim, 6, 2);
    expect(reported(sim)).toEqual([{ x: 1, y: 1, remaining: 7 }]);
    sim.world.store.y[prey] = fromInt(2) - 1;
    expect(reported(sim)).toEqual([]);
  });

  it("is detected by a structure within range as well as by a unit", () => {
    const sim = markedFixture();
    spawnHut(sim, 6, 2);
    expect(reported(sim)).toEqual([{ x: 1, y: 1, remaining: 7 }]);
  });

  it("never reports a mark near only another player's unit", () => {
    const sim = markedFixture();
    const prey = spawnPrey(sim, 6, 6);
    sim.world.store.owner[prey] = 1;
    expect(reported(sim)).toEqual([]);
  });

  it("reports the remaining ticks exactly, up to the schema maximum", () => {
    const sim = markedFixture();
    spawnPrey(sim, 6, 6);
    sim.world.disturbance.cells[cellIndex(5, 5)] = 12000;
    expect(reported(sim)).toEqual([{ x: 1, y: 1, remaining: 12000 }]);
  });

  it("gives identical snapshots for a wyrm at two tiles of the same coarse cell", () => {
    const snapshotFor = (x: number, y: number): Reported[] => {
      const { sim } = newRig();
      spawnPrey(sim, 6, 6);
      sim.world.disturbance.note(x, y);
      sim.world.disturbance.settle();
      return reported(sim);
    };
    const first = snapshotFor(4, 4);
    expect(first).toHaveLength(1);
    expect(snapshotFor(7, 7)).toEqual(first);
    expect(snapshotFor(5, 6)).toEqual(first);
  });

  it("gives identical snapshots whether the wyrm hunted or roamed into the cell", () => {
    const snapshotFor = (hunting: boolean): Reported[] => {
      const { sim, vibration } = newRig();
      spawnPrey(sim, 2, 6);
      spawnWyrm(sim, 2, 2);
      if (hunting) setPeak(vibration, 3, 2, 200);
      sim.step();
      return reported(sim);
    };
    const roamed = snapshotFor(false);
    expect(roamed.length).toBeGreaterThan(0);
    expect(roamed.map((cell) => cell.remaining)).toEqual(
      snapshotFor(true).map((cell) => cell.remaining),
    );
  });

  it("reports a mark whose cell centre is in current fog vision even beyond the range", () => {
    const { sim, add } = wyrmFog();
    installWyrmDisturbance(sim, { ...rules, disturbanceRange: 1000 });
    add("scout", 0, 12, 10);
    const seen = cellIndex40(9, 10);
    sim.world.disturbance.cells[seen] = 3;
    sim.world.disturbance.cells[cellIndex40(20, 10)] = 3;
    sim.step();
    const { x, y, remaining } = buildSnapshot(sim, [], 0).message.disturbance;
    expect(Array.from(x)).toEqual([2]);
    expect(Array.from(y)).toEqual([2]);
    expect(Array.from(remaining)).toEqual([2]);
  });
});

function cellIndex40(x: number, y: number): number {
  return Math.floor(y / CELL) * (40 / CELL) + Math.floor(x / CELL);
}
