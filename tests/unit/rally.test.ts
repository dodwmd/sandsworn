import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import { EntityKind } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import { NEAREST_FREE_RADIUS } from "../../src/sim/goals";
import { spawnEntity } from "../../src/sim/world";
import type { Sim } from "../../src/sim/tick";
import {
  addStructure,
  entitiesOfDef,
  DEFS,
  queueUnit,
  send,
  stepAll,
  tileOf,
  withWorks,
} from "./support/productionFixture";

const HAULER = DEFS.unit("hauler")?.index ?? -1;
const RALLY = { x: 18, y: 12 } as const;
const BUILD_TICKS = 40;

function trainGrunt(sim: Sim, works: number): number {
  queueUnit(sim, works, "grunt");
  stepAll(sim, BUILD_TICKS);
  const [grunt] = entitiesOfDef(sim, "grunt");
  return grunt;
}

function fillAround(sim: Sim, centre: { x: number; y: number }): void {
  for (let y = centre.y - NEAREST_FREE_RADIUS; y <= centre.y; y++) {
    for (let x = 0; x <= centre.x + NEAREST_FREE_RADIUS; x++) {
      spawnEntity(sim.world, {
        def: HAULER,
        kind: EntityKind.unit,
        owner: 1,
        x: fromInt(x),
        y: fromInt(y),
        hp: 1,
      });
    }
  }
}

const goalOf = (sim: Sim, id: number): [number, number] => [
  sim.world.store.destX[id],
  sim.world.store.destY[id],
];

describe("rally point", () => {
  it("makes a new unit spawn at the exit and walk to the rally cell", () => {
    const { sim, works } = withWorks();
    expect(send(sim, { type: "setRally", producerId: works, ...RALLY })).toEqual([]);
    const grunt = trainGrunt(sim, works);
    expect(tileOf(sim, grunt)).toEqual([10, 4]);
    expect(sim.world.store.order[grunt]).toBe(Order.Move);
    expect(goalOf(sim, grunt)).toEqual([RALLY.x, RALLY.y]);
  });

  it("leaves the unit idle at the exit when no rally is set", () => {
    const { sim, works } = withWorks();
    const grunt = trainGrunt(sim, works);
    expect(tileOf(sim, grunt)).toEqual([10, 4]);
    expect(sim.world.store.order[grunt]).toBe(Order.Idle);
  });

  it("gives units finished on the same tick their own goals around one rally cell", () => {
    const { sim, works } = withWorks();
    const second = addStructure(sim, "works", 0, [14, 2]);
    for (const producerId of [works, second]) {
      sim.submit({ type: "setRally", producerId, ...RALLY }, 0);
      sim.submit({ type: "queueUnit", player: 0, producerId, unitId: "grunt" }, 0);
    }
    stepAll(sim, BUILD_TICKS);
    const grunts = entitiesOfDef(sim, "grunt");
    const goals = grunts.map((id) => goalOf(sim, id).join(","));
    expect(goals).toHaveLength(2);
    expect(new Set(goals).size).toBe(2);
    for (const id of grunts) {
      expect(sim.world.store.order[id]).toBe(Order.Move);
      const [x, y] = goalOf(sim, id);
      expect(Math.max(Math.abs(x - RALLY.x), Math.abs(y - RALLY.y))).toBeLessThanOrEqual(1);
    }
  });

  it("leaves the unit idle at the exit when every cell near the rally is occupied", () => {
    const { sim, works } = withWorks();
    const corner = { x: 0, y: 23 };
    send(sim, { type: "setRally", producerId: works, ...corner });
    fillAround(sim, corner);
    const grunt = trainGrunt(sim, works);
    expect(tileOf(sim, grunt)).toEqual([10, 4]);
    expect(sim.world.store.order[grunt]).toBe(Order.Idle);
  });

  it("stops redirecting new units once cleared", () => {
    const { sim, works } = withWorks();
    send(sim, { type: "setRally", producerId: works, ...RALLY });
    expect(send(sim, { type: "clearRally", producerId: works })).toEqual([]);
    const grunt = trainGrunt(sim, works);
    expect(sim.world.store.order[grunt]).toBe(Order.Idle);
    expect(sim.world.production.rally.size).toBe(0);
  });

  it("keeps the latest rally when it is set twice", () => {
    const { sim, works } = withWorks();
    send(sim, { type: "setRally", producerId: works, ...RALLY });
    send(sim, { type: "setRally", producerId: works, x: 3, y: 20 });
    expect(goalOf(sim, trainGrunt(sim, works))).toEqual([3, 20]);
  });

  it("does not move units that were already produced", () => {
    const { sim, works } = withWorks();
    const grunt = trainGrunt(sim, works);
    send(sim, { type: "setRally", producerId: works, ...RALLY });
    expect(sim.world.store.order[grunt]).toBe(Order.Idle);
  });
});

describe("rally validation", () => {
  it("rejects a structure that produces nothing", () => {
    const { sim } = withWorks();
    const [plant] = entitiesOfDef(sim, "plant");
    expect(send(sim, { type: "setRally", producerId: plant, ...RALLY })).toEqual(["notProducer"]);
    expect(send(sim, { type: "clearRally", producerId: plant })).toEqual(["notProducer"]);
  });

  it("rejects another player's producer", () => {
    const { sim } = withWorks();
    const theirs = addStructure(sim, "works", 1, [14, 14]);
    expect(send(sim, { type: "setRally", producerId: theirs, ...RALLY })).toEqual(["wrongOwner"]);
    expect(send(sim, { type: "clearRally", producerId: theirs })).toEqual(["wrongOwner"]);
    expect(sim.world.production.rally.size).toBe(0);
  });

  it("rejects a unit entity even if its def index names a producer", () => {
    const { sim, works } = withWorks();
    const impostor = spawnEntity(sim.world, {
      def: sim.world.store.def[works],
      kind: EntityKind.unit,
      owner: 0,
      x: 0,
      y: 0,
      hp: 1,
    });
    expect(send(sim, { type: "setRally", producerId: impostor, ...RALLY })).toEqual([
      "notProducer",
    ]);
    expect(send(sim, { type: "clearRally", producerId: impostor })).toEqual(["notProducer"]);
  });

  it("rejects a unit and an unknown id", () => {
    const { sim, works } = withWorks();
    const grunt = trainGrunt(sim, works);
    expect(send(sim, { type: "setRally", producerId: grunt, ...RALLY })).toEqual(["notProducer"]);
    expect(send(sim, { type: "setRally", producerId: 900, ...RALLY })).toEqual(["unknownUnit"]);
  });

  it.each([
    [-1, 5],
    [5, -1],
    [24, 5],
    [5, 24],
    [1.5, 5],
    [5, 2.5],
  ])("rejects the cell %d,%d", (x, y) => {
    const { sim, works } = withWorks();
    expect(send(sim, { type: "setRally", producerId: works, x, y })).toEqual(["invalidTile"]);
    expect(sim.world.production.rally.size).toBe(0);
  });

  it("accepts a clear when no rally is set", () => {
    const { sim, works } = withWorks();
    expect(send(sim, { type: "clearRally", producerId: works })).toEqual([]);
  });
});

describe("rally and id reuse", () => {
  it("never hands a freed producer's rally to the structure built on its id", () => {
    const { sim, works } = withWorks();
    send(sim, { type: "setRally", producerId: works, ...RALLY });
    sim.world.store.free(works);
    const rebuilt = addStructure(sim, "works", 0, [10, 2]);
    expect(rebuilt).toBe(works);
    stepAll(sim, 1);
    expect(sim.world.production.rally.size).toBe(0);
    expect(sim.world.store.order[trainGrunt(sim, rebuilt)]).toBe(Order.Idle);
  });
});
