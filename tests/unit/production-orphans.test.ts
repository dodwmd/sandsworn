import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { MAX_SUPPLIES, spawnEntity } from "../../src/sim/world";
import type { LoggedCommand } from "../../src/sim/commands";
import type { Sim } from "../../src/sim/tick";
import {
  addStructure,
  DEFS,
  entitiesOfDef,
  itemsOf,
  queueStructure,
  queueUnit,
  send,
  stepAll,
  supplies,
  withWorks,
} from "./support/productionFixture";

function haulerAt(sim: Sim, id: number): void {
  const hauler = DEFS.unit("hauler");
  sim.world.store.free(id);
  const reused = spawnEntity(sim.world, {
    def: hauler?.index ?? -1,
    kind: EntityKind.unit,
    owner: 0,
    x: 0,
    y: 0,
    hp: 1,
  });
  expect(reused).toBe(id);
}

describe("orphaned production", () => {
  it("does not touch state when a placeStructure command is rejected", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    stepAll(sim, 3);
    sim.world.store.free(works);
    const before = [supplies(sim), itemsOf(sim).length];
    const [handler] = sim.handlers;
    const place = { type: "placeStructure", player: 0, structureId: "plant", x: 6, y: 6 } as const;
    expect(handler(sim.world, 0, place)).toBe("notReady");
    expect([supplies(sim), itemsOf(sim).length]).toEqual(before);
  });

  it("replays a tick with a rejected placement and a queue exactly as it ran live", () => {
    const scenario = (): Sim => {
      const { sim, works } = withWorks();
      queueUnit(sim, works, "grunt");
      stepAll(sim, 3);
      sim.world.store.free(works);
      sim.world.players[0].supplies = 100;
      return sim;
    };
    const live = scenario();
    live.submit({ type: "placeStructure", player: 0, structureId: "plant", x: 6, y: 6 }, 0);
    live.submit({ type: "queueStructure", player: 0, structureId: "plant" }, 0);
    const liveReasons = live
      .step()
      .flatMap((e) => (e.type === "commandRejected" ? [e.reason] : []));
    const replay = scenario();
    const lastTick = live.world.tick - 1;
    const applied = live.log.filter((entry) => entry.tick === lastTick);
    applied.forEach(({ player, command }: LoggedCommand) => {
      replay.submit(command, player);
    });
    const replayReasons = replay
      .step()
      .flatMap((e) => (e.type === "commandRejected" ? [e.reason] : []));
    expect(liveReasons).toEqual(["notReady"]);
    expect(applied.map((entry) => entry.command.type)).toEqual(["queueStructure"]);
    expect(replayReasons).toEqual([]);
    expect(supplies(live)).toBe(supplies(replay));
    expect(itemsOf(live)).toEqual(itemsOf(replay));
  });

  it("refunds and drops items whose producer id was reused by another unit", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    send(sim, { type: "setRally", producerId: works, x: 20, y: 20 });
    stepAll(sim, 3);
    haulerAt(sim, works);
    stepAll(sim, 20);
    expect(entitiesOfDef(sim, "grunt")).toHaveLength(0);
    expect(itemsOf(sim)).toHaveLength(0);
    expect(supplies(sim)).toBe(1000);
    expect(sim.world.production.rally.size).toBe(0);
  });

  it("does not hand a freed producer's queue and rally to a new producer on the same id", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    send(sim, { type: "setRally", producerId: works, x: 20, y: 20 });
    sim.world.store.free(works);
    expect(addStructure(sim, "works", 0, [14, 2])).toBe(works);
    stepAll(sim, 1);
    expect(itemsOf(sim)).toHaveLength(0);
    expect(sim.world.production.rally.size).toBe(0);
  });

  it("keeps the queue and rally of a producer built on a reused id", () => {
    const { sim, works } = withWorks();
    sim.world.store.free(works);
    expect(addStructure(sim, "works", 0, [10, 2])).toBe(works);
    queueUnit(sim, works, "hauler");
    send(sim, { type: "setRally", producerId: works, x: 20, y: 20 });
    stepAll(sim, 5);
    const [unitId] = entitiesOfDef(sim, "hauler");
    expect([sim.world.store.destX[unitId], sim.world.store.destY[unitId]]).toEqual([20, 20]);
  });

  it("keeps a live producer's queue and rally across ticks", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    send(sim, { type: "setRally", producerId: works, x: 20, y: 20 });
    stepAll(sim, 2);
    expect(itemsOf(sim)).toHaveLength(1);
    expect(sim.world.production.rally.size).toBe(1);
  });

  it("drops the rally entry of a producer that is gone", () => {
    const { sim, works } = withWorks();
    send(sim, { type: "setRally", producerId: works, x: 20, y: 20 });
    sim.world.store.free(works);
    stepAll(sim, 1);
    expect(sim.world.production.rally.size).toBe(0);
  });

  it("keeps a structure queue item when a producer is gone", () => {
    const { sim, works } = withWorks();
    queueStructure(sim, "plant");
    sim.world.store.free(works);
    stepAll(sim, 1);
    expect(itemsOf(sim)).toHaveLength(1);
  });

  it("clamps an orphan refund to the supply ceiling", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    stepAll(sim, 3);
    sim.world.players[0].supplies = MAX_SUPPLIES - 1;
    sim.world.store.free(works);
    stepAll(sim, 1);
    expect(supplies(sim)).toBe(MAX_SUPPLIES);
  });

  it("clamps a cancel refund to the supply ceiling", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    stepAll(sim, 3);
    sim.world.players[0].supplies = MAX_SUPPLIES - 1;
    send(sim, { type: "cancelQueue", player: 0, itemId: itemsOf(sim)[0].id });
    expect(supplies(sim)).toBe(MAX_SUPPLIES);
  });

  it("does not count a dead works' queued items against a new works on the same id", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    queueUnit(sim, works, "grunt");
    queueUnit(sim, works, "grunt");
    sim.world.store.free(works);
    expect(addStructure(sim, "works", 0, [14, 2])).toBe(works);
    const [handler] = sim.handlers;
    const command = { type: "queueUnit", player: 0, producerId: works, unitId: "grunt" } as const;
    expect(handler(sim.world, 0, command)).toBeNull();
  });

  it("still enforces the queue limit on the live works", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    queueUnit(sim, works, "grunt");
    queueUnit(sim, works, "grunt");
    expect(queueUnit(sim, works, "grunt")).toEqual(["queueFull"]);
  });

  it("drops a producer's unfinished unit before it can complete on the tick the producer died", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "hauler");
    stepAll(sim, 3);
    sim.world.store.free(works);
    stepAll(sim, 5);
    expect(entitiesOfDef(sim, "hauler")).toHaveLength(0);
    expect(itemsOf(sim)).toHaveLength(0);
  });

  it("does not count a dead works' unpaid cost as owed while its spent is unrefunded", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    sim.world.store.free(works);
    expect(addStructure(sim, "works", 0, [14, 2])).toBe(works);
    sim.world.players[0].supplies = 100;
    const [handler] = sim.handlers;
    const command = { type: "queueUnit", player: 0, producerId: works, unitId: "grunt" } as const;
    expect(handler(sim.world, 0, command)).toBeNull();
  });

  it("does not let a command cancel a dead works' item before the sweep refunds it", () => {
    const { sim, works } = withWorks();
    queueUnit(sim, works, "grunt");
    const [item] = itemsOf(sim);
    sim.world.store.free(works);
    const [handler] = sim.handlers;
    const command = { type: "cancelQueue", player: 0, itemId: item.id } as const;
    const before = supplies(sim);
    expect(handler(sim.world, 0, command)).toBe("unknownItem");
    expect(supplies(sim)).toBe(before);
  });
});
