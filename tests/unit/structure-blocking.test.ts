import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import type { Footprint } from "../../src/sim/footprints";
import { assignDistinctGoals } from "../../src/sim/goals";
import type { Point } from "../../src/sim/pathfinding";
import { createWorld, spawnEntity } from "../../src/sim/world";
import { STRUCTURE_DEF, UNIT_DEF } from "./support/orderFixture";
import { hashWorld } from "../../src/sim/hash";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import {
  footprintRect,
  infantry,
  inside,
  makeShippedSim,
  placeStructure,
  touchesRect,
  type Rect,
} from "./support/yardFixture";

const SIZE = 24;
const ANCHOR = 10;
const TICK_CAP = 1500;
const GROUP = 6;
const SHIPPED = ["yard", "power", "refinery", "factory"] as const;

function yardSim(defId: string): { sim: Sim; rect: Rect; structureId: number } {
  const sim = makeShippedSim(SIZE);
  const structureId = placeStructure(sim, defId, ANCHOR, ANCHOR);
  return { sim, rect: footprintRect(defId, ANCHOR, ANCHOR), structureId };
}

function walk(sim: Sim, id: number, rect: Rect): { entered: boolean; arrived: boolean } {
  let entered = false;
  sim.step();
  for (let tick = 0; tick < TICK_CAP && sim.world.store.order[id] !== Order.Idle; tick++) {
    sim.step();
    entered ||= touchesRect(sim, id, rect);
  }
  return { entered, arrived: sim.world.store.order[id] === Order.Idle };
}

describe.each(SHIPPED)("infantry ordered past a %s", (defId) => {
  const { rect } = yardSim(defId);
  const columns = Array.from({ length: rect.w }, (_, dx) => rect.x + dx);
  const rows = Array.from({ length: rect.h }, (_, dy) => rect.y + dy);

  it.each(columns)("crossing the footprint top to bottom at column %i", (column) => {
    const { sim, rect: footprint } = yardSim(defId);
    const id = infantry(sim, column, 3);
    sim.submit({ type: "move", unitIds: [id], x: column, y: 19 }, 0);
    const result = walk(sim, id, footprint);
    expect(result.entered).toBe(false);
    expect([toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])]).toEqual([column, 19]);
  });

  it.each(rows)("crossing the footprint left to right at row %i", (row) => {
    const { sim, rect: footprint } = yardSim(defId);
    const id = infantry(sim, 3, row);
    sim.submit({ type: "move", unitIds: [id], x: 19, y: row }, 0);
    const result = walk(sim, id, footprint);
    expect(result.entered).toBe(false);
    expect([toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])]).toEqual([19, row]);
  });
});

describe("goals around a structure", () => {
  it("never lands on any tile of a 3x3 yard when the whole group is sent to its centre", () => {
    const { sim, rect } = yardSim("yard");
    const ids = Array.from({ length: 20 }, (_, index) => infantry(sim, index, 2));
    sim.submit({ type: "move", unitIds: ids, x: 11, y: 11 }, 0);
    sim.step();
    const { destX, destY } = sim.world.store;
    const goals = ids.map((id) => `${String(destX[id])},${String(destY[id])}`);
    expect(new Set(goals).size).toBe(ids.length);
    for (const id of ids) expect(inside(rect, destX[id], destY[id])).toBe(false);
  });

  it("gives a single unit ordered onto each footprint tile the nearest free tile", () => {
    const { rect } = yardSim("yard");
    for (let dx = 0; dx < rect.w; dx++) {
      for (let dy = 0; dy < rect.h; dy++) {
        const { sim } = yardSim("yard");
        const id = infantry(sim, 2, 2);
        sim.submit({ type: "move", unitIds: [id], x: rect.x + dx, y: rect.y + dy }, 0);
        sim.step();
        expect(inside(rect, sim.world.store.destX[id], sim.world.store.destY[id])).toBe(false);
      }
    }
  });

  it("keeps a goal on a tile where another unit stands, since only structures reserve goals", () => {
    const { sim } = yardSim("yard");
    infantry(sim, 4, 4);
    const mover = infantry(sim, 2, 2);
    sim.submit({ type: "move", unitIds: [mover], x: 4, y: 4 }, 0);
    sim.step();
    const { destX, destY } = sim.world.store;
    expect([destX[mover], destY[mover]]).toEqual([4, 4]);
  });

  it("lets a unit stand on every tile adjacent to the footprint", () => {
    const { rect } = yardSim("yard");
    const ring: [number, number][] = [];
    for (let x = rect.x - 1; x <= rect.x + rect.w; x++) {
      for (let y = rect.y - 1; y <= rect.y + rect.h; y++) {
        if (!inside(rect, x, y)) ring.push([x, y]);
      }
    }
    for (const [x, y] of ring) {
      const { sim } = yardSim("yard");
      const id = infantry(sim, 2, 2);
      sim.submit({ type: "move", unitIds: [id], x, y }, 0);
      walk(sim, id, rect);
      expect([toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])]).toEqual([x, y]);
    }
  });
});

describe("structures placed and destroyed at runtime", () => {
  it("frees every footprint tile on the tick after the structure is destroyed", () => {
    const { sim, rect, structureId } = yardSim("yard");
    sim.step();
    sim.world.store.free(structureId);
    const id = infantry(sim, 11, 3);
    sim.submit({ type: "move", unitIds: [id], x: 11, y: 19 }, 0);
    expect(walk(sim, id, rect).entered).toBe(true);
    expect([toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])]).toEqual([11, 19]);
  });

  it("blocks a structure placed after units already planned a route through its tiles", () => {
    const sim = makeShippedSim(SIZE);
    const id = infantry(sim, 11, 3);
    sim.submit({ type: "move", unitIds: [id], x: 11, y: 19 }, 0);
    sim.step();
    placeStructure(sim, "yard", ANCHOR, ANCHOR);
    sim.submit({ type: "move", unitIds: [id], x: 11, y: 19 }, 0);
    expect(walk(sim, id, footprintRect("yard", ANCHOR, ANCHOR)).entered).toBe(false);
  });
});

describe("goal assignment sees the structures standing at the time of the order", () => {
  it("lands exactly on a footprint tile once the structure is freed after an earlier order", () => {
    const { sim, structureId } = yardSim("yard");
    const first = infantry(sim, 2, 2);
    sim.submit({ type: "move", unitIds: [first], x: 11, y: 11 }, 0);
    sim.step();
    sim.world.store.free(structureId);
    const second = infantry(sim, 2, 3);
    sim.submit({ type: "move", unitIds: [second], x: 11, y: 11 }, 0);
    sim.step();
    const { destX, destY } = sim.world.store;
    expect([destX[second], destY[second]]).toEqual([11, 11]);
  });

  it("keeps a goal outside a yard placed after an earlier order", () => {
    const sim = makeShippedSim(SIZE);
    const first = infantry(sim, 2, 2);
    sim.submit({ type: "move", unitIds: [first], x: 11, y: 11 }, 0);
    sim.step();
    placeStructure(sim, "yard", ANCHOR, ANCHOR);
    const second = infantry(sim, 2, 3);
    sim.submit({ type: "move", unitIds: [second], x: 11, y: 11 }, 0);
    sim.step();
    const { destX, destY } = sim.world.store;
    expect(inside(footprintRect("yard", ANCHOR, ANCHOR), destX[second], destY[second])).toBe(false);
  });
});

describe("a crowd around a yard at shipped speeds", () => {
  it("never enters the footprint and every unit arrives", () => {
    const { sim, rect } = yardSim("yard");
    const ids = Array.from({ length: 60 }, (_, index) =>
      infantry(sim, 2 + (index % 10), 1 + Math.floor(index / 10)),
    );
    sim.submit({ type: "move", unitIds: ids, x: 12, y: 20 }, 0);
    let entered = false;
    sim.step();
    for (let tick = 0; tick < TICK_CAP * 4; tick++) {
      sim.step();
      entered ||= ids.some((id) => touchesRect(sim, id, rect));
      if (ids.every((id) => sim.world.store.order[id] === Order.Idle)) break;
    }
    expect(entered).toBe(false);
    for (const id of ids) {
      expect(sim.world.store.order[id]).toBe(Order.Idle);
      expect(toInt(sim.world.store.y[id])).toBeGreaterThanOrEqual(15);
    }
  });
});

describe("replay determinism with structures", () => {
  function hashes(): string[] {
    const { sim } = yardSim("yard");
    const ids = [infantry(sim, 3, 3), infantry(sim, 4, 3), infantry(sim, 11, 2)];
    sim.submit({ type: "move", unitIds: ids, x: 11, y: 18 }, 0);
    const trace: string[] = [];
    for (let tick = 0; tick < 300; tick++) {
      sim.step();
      trace.push(hashWorld(sim.world));
    }
    return trace;
  }

  it("produces the same hash on every tick across two runs", () => {
    expect(hashes()).toEqual(hashes());
  });
});

interface OffDiagonalCase {
  label: string;
  size: Footprint;
  anchor: Point;
  target: Point;
}

const OFF_DIAGONAL: readonly OffDiagonalCase[] = [
  {
    label: "3x2 refinery at (10,4)",
    size: { w: 3, h: 2 },
    anchor: { x: 10, y: 4 },
    target: { x: 11, y: 5 },
  },
  {
    label: "2x3 structure at (4,10)",
    size: { w: 2, h: 3 },
    anchor: { x: 4, y: 10 },
    target: { x: 5, y: 11 },
  },
  {
    label: "3x2 structure at the top-right edge",
    size: { w: 3, h: 2 },
    anchor: { x: 21, y: 0 },
    target: { x: 22, y: 1 },
  },
  {
    label: "2x3 structure at the bottom-left edge",
    size: { w: 2, h: 3 },
    anchor: { x: 0, y: 21 },
    target: { x: 1, y: 22 },
  },
];

function goalsAroundStructure({ size, anchor, target }: OffDiagonalCase): Point[] {
  const world = createWorld({ width: SIZE, height: SIZE, seed: 1, players: [] });
  spawnEntity(world, {
    def: STRUCTURE_DEF,
    kind: EntityKind.structure,
    owner: 0,
    x: fromInt(anchor.x),
    y: fromInt(anchor.y),
    hp: 1,
  });
  const ids = Array.from({ length: GROUP }, (_, index) =>
    spawnEntity(world, {
      def: UNIT_DEF,
      kind: EntityKind.unit,
      owner: 0,
      x: fromInt(index),
      y: fromInt(SIZE - 1),
      hp: 1,
    }),
  );
  assignDistinctGoals(world, ids, target, [size]);
  return ids.map((id) => ({ x: world.store.destX[id], y: world.store.destY[id] }));
}

describe("a group's goals stay outside a structure that is not square or not on the diagonal", () => {
  it.each(OFF_DIAGONAL)("$label", (scenario) => {
    const goals = goalsAroundStructure(scenario);
    const rect = { ...scenario.anchor, ...scenario.size };
    for (const goal of goals) expect(inside(rect, goal.x, goal.y)).toBe(false);
    expect(new Set(goals.map(({ x, y }) => `${String(x)},${String(y)}`)).size).toBe(GROUP);
  });
});
