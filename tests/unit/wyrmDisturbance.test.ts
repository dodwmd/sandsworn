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

  it("refreshes a cell to the full lifetime while the wyrm keeps moving inside it", () => {
    const { sim } = newRig();
    sim.world.disturbance.note(1, 1);
    sim.world.disturbance.settle();
    sim.world.disturbance.settle();
    sim.world.disturbance.note(2, 2);
    sim.world.disturbance.settle();
    expect(sim.world.disturbance.cells[0]).toBe(TICKS);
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

interface Detector {
  readonly kind: "unit" | "structure";
  readonly x: number;
  readonly y: number;
  readonly nudge?: number;
  readonly owner?: number;
}

interface Detection {
  readonly name: string;
  readonly detectors: readonly Detector[];
  readonly viewer?: number;
  readonly remaining?: number;
  readonly expected: readonly Reported[];
}

const MARK_TILE = { x: 9, y: 1 };
const MARK_CELL = { x: 2, y: 0 };
const marked7 = [{ ...MARK_CELL, remaining: 7 }];

const detections: readonly Detection[] = [
  { name: "no detector near the mark", detectors: [{ kind: "unit", x: 0, y: 9 }], expected: [] },
  {
    name: "a unit exactly at the range of the cell centre",
    detectors: [{ kind: "unit", x: 10, y: 6 }],
    expected: marked7,
  },
  {
    name: "a unit a hair beyond the range",
    detectors: [{ kind: "unit", x: 10, y: 6, nudge: 1 }],
    expected: [],
  },
  {
    name: "a structure within range",
    detectors: [{ kind: "structure", x: 10, y: 6 }],
    expected: marked7,
  },
  {
    name: "a structure a hair beyond the range",
    detectors: [{ kind: "structure", x: 10, y: 6, nudge: 1 }],
    expected: [],
  },
  {
    name: "only another player's unit, viewed as player 0",
    detectors: [{ kind: "unit", x: 10, y: 6, owner: 1 }],
    expected: [],
  },
  {
    name: "the viewer's own unit when the viewer is player 1",
    detectors: [{ kind: "unit", x: 10, y: 6, owner: 1 }],
    viewer: 1,
    expected: marked7,
  },
  {
    name: "only player 0's unit, viewed as player 1",
    detectors: [{ kind: "unit", x: 10, y: 6 }],
    viewer: 1,
    expected: [],
  },
  {
    name: "a mark with one tick left",
    detectors: [{ kind: "unit", x: 10, y: 2 }],
    remaining: 1,
    expected: [{ ...MARK_CELL, remaining: 1 }],
  },
  {
    name: "a mark at the schema maximum of ticks",
    detectors: [{ kind: "unit", x: 10, y: 2 }],
    remaining: 12000,
    expected: [{ ...MARK_CELL, remaining: 12000 }],
  },
];

function detectionSim(detection: Detection): Sim {
  const { sim } = newRig();
  const index = cellIndex(MARK_TILE.x, MARK_TILE.y);
  sim.world.disturbance.cells[index] = detection.remaining ?? 7;
  for (const detector of detection.detectors) {
    const id =
      detector.kind === "unit"
        ? spawnPrey(sim, detector.x, detector.y)
        : spawnHut(sim, detector.x, detector.y);
    sim.world.store.owner[id] = detector.owner ?? 0;
    sim.world.store.y[id] += detector.nudge ?? 0;
  }
  return sim;
}

describe("wyrm disturbance per player", () => {
  it.each(detections)("reports for $name", (detection) => {
    expect(reported(detectionSim(detection), detection.viewer ?? 0)).toEqual(detection.expected);
  });

  it("gives identical snapshots for a wyrm at any tile of the same coarse cell", () => {
    const snapshotFor = (x: number, y: number): Reported[] => {
      const { sim } = newRig();
      spawnPrey(sim, 10, 6);
      sim.world.disturbance.note(x, y);
      sim.world.disturbance.settle();
      return reported(sim);
    };
    const first = snapshotFor(8, 0);
    expect(first).toEqual([{ ...MARK_CELL, remaining: TICKS }]);
    for (const [x, y] of [
      [11, 3],
      [9, 1],
      [10, 2],
    ]) {
      expect(snapshotFor(x, y)).toEqual(first);
    }
  });

  it("gives identical snapshots whether the wyrm hunted or roamed into the cell", () => {
    const snapshotFor = (hunting: boolean): Reported[] => {
      const { sim, vibration } = newRig();
      spawnPrey(sim, 2, 9);
      spawnWyrm(sim, 2, 6);
      if (hunting) setPeak(vibration, 3, 6, 200);
      sim.step();
      return reported(sim);
    };
    const roamed = snapshotFor(false);
    expect(roamed).toEqual([{ x: 0, y: 1, remaining: TICKS }]);
    expect(snapshotFor(true)).toEqual(roamed);
  });

  it("reports a mark whose cell centre is in current fog vision even beyond the range", () => {
    const { sim, add } = wyrmFog();
    installWyrmDisturbance(sim, { ...rules, disturbanceRange: 1000 });
    add("scout", 0, 31, 8);
    sim.world.disturbance.cells[cellIndex40(29, 5)] = 3;
    sim.world.disturbance.cells[cellIndex40(20, 10)] = 3;
    sim.step();
    const { x, y, remaining } = buildSnapshot(sim, [], 0).message.disturbance;
    expect([Array.from(x), Array.from(y), Array.from(remaining)]).toEqual([[7], [1], [2]]);
  });

  it("measures range from the on-map part of an edge cell when the map is not a multiple of the cell size", () => {
    const { sim } = rig();
    installWyrmDisturbance(sim, { ...rules, disturbanceRange: 1000, disturbanceCellSize: 5 });
    sim.world.disturbance.cells[2 * 3 + 2] = 4;
    spawnPrey(sim, 11, 11);
    expect(reported(sim)).toEqual([{ x: 2, y: 2, remaining: 4 }]);
  });
});

function cellIndex40(x: number, y: number): number {
  return Math.floor(y / CELL) * (40 / CELL) + Math.floor(x / CELL);
}
