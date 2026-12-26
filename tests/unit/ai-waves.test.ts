import { describe, expect, it } from "vitest";
import type { AiCommand, EnemyConfig } from "../../src/ai/types";
import { built, config, pending, plan, snapshot, unit } from "./support/aiFixtures";

function launched(...args: Parameters<typeof plan>): AiCommand[] {
  return plan(...args).filter((c) => c.type === "attackMove");
}

describe("waves", () => {
  const economy = built("power", "refinery", "barracks", "factory");
  const army = [
    unit(39, "infantry", "busy"),
    unit(41, "infantry"),
    unit(42, "infantry"),
    unit(43, "scout-buggy"),
    unit(44, "infantry"),
    unit(45, "medium-tank", "busy"),
    unit(46, "harvester", "harvesting"),
  ];
  const ready = { structures: economy, units: army };

  it("attack-moves exactly the wave composition at the wave tick", () => {
    const snap = snapshot({ ...ready, glintSites: [{ x: 1, y: 2 }] });
    expect(launched(snap, config, 600)).toEqual([
      { type: "attackMove", unitIds: [41, 42, 43], x: 11, y: 57 },
    ]);
  });

  it("targets a visible enemy yard when one is in the snapshot", () => {
    const snap = snapshot({
      ...ready,
      visibleEnemyStructures: [
        { id: 3, defId: "power", x: 5, y: 6 },
        { id: 4, defId: "yard", x: 13, y: 59 },
      ],
    });
    expect(launched(snap, config, 600)).toEqual([
      { type: "attackMove", unitIds: [41, 42, 43], x: 13, y: 59 },
    ]);
  });

  it("does not launch before the wave tick", () => {
    expect(plan(snapshot(ready), config, 599)).toEqual([]);
  });

  it("stocks the next wave once the build order is done", () => {
    const snap = snapshot({
      structures: economy,
      units: [unit(46, "harvester", "harvesting"), unit(41, "infantry")],
    });
    expect(plan(snap, config, 100)).toEqual([
      { type: "queueUnit", player: 2, producerId: 22, unitId: "infantry" },
    ]);
  });

  it("does not stock while the build order is unfinished", () => {
    const snap = snapshot({
      structures: built("power"),
      units: [unit(46, "harvester", "harvesting")],
    });
    const types = plan(snap, config, 100).map((c) => c.type);
    expect(types).not.toContain("queueUnit");
  });

  it("does not stock units already pending", () => {
    const snap = snapshot({
      structures: economy,
      units: [unit(46, "harvester", "harvesting")],
      pendingUnits: [pending("infantry"), pending("infantry"), pending("scout-buggy")],
    });
    expect(plan(snap, config, 100)).toEqual([]);
  });

  it("stocks the following wave after the first has launched", () => {
    const snap = snapshot({ structures: economy, units: [unit(46, "harvester", "harvesting")] });
    expect(plan(snap, config, 700, { launchedWaves: 1 })).toEqual([
      { type: "queueUnit", player: 2, producerId: 23, unitId: "medium-tank" },
    ]);
  });

  it("waits for supplies before stocking", () => {
    const snap = snapshot({
      structures: economy,
      supplies: 49,
      units: [unit(46, "harvester", "harvesting")],
    });
    expect(plan(snap, config, 100)).toEqual([]);
  });

  it("launches one tick after the wave tick", () => {
    expect(launched(snapshot(ready), config, 601)).toEqual([
      { type: "attackMove", unitIds: [41, 42, 43], x: 11, y: 57 },
    ]);
  });

  it("returns nothing at the wave tick when no unit is idle", () => {
    const snap = snapshot({ structures: economy, units: [unit(39, "infantry", "busy")] });
    expect(launched(snap, config, 600)).toEqual([]);
  });

  it("launches the full composition once its units arrive after the wave tick", () => {
    const early = snapshot({ structures: economy });
    expect(launched(early, config, 600)).toEqual([]);
    const late = snapshot({
      structures: economy,
      units: [unit(48, "infantry"), unit(49, "infantry"), unit(50, "scout-buggy")],
    });
    expect(launched(late, config, 640)).toEqual([
      { type: "attackMove", unitIds: [48, 49, 50], x: 11, y: 57 },
    ]);
  });

  it("does not send a unit that is already attacking", () => {
    const snap = snapshot({ structures: economy, units: [unit(48, "infantry", "busy")] });
    expect(launched(snap, config, 610)).toEqual([]);
  });

  it("adds the compositions of waves that share a tick", () => {
    const shared: EnemyConfig = {
      ...config,
      waves: [
        { tick: 600, units: ["infantry"] },
        { tick: 600, units: ["scout-buggy", "medium-tank"] },
      ],
    };
    const snap = snapshot({
      structures: economy,
      units: [unit(41, "infantry"), unit(43, "scout-buggy"), unit(47, "medium-tank")],
    });
    expect(launched(snap, shared, 600)).toEqual([
      { type: "attackMove", unitIds: [41, 43, 47], x: 11, y: 57 },
    ]);
  });

  it("launches the later wave composition, not the merged group again, after a shared tick", () => {
    const shared: EnemyConfig = {
      ...config,
      waves: [
        { tick: 600, units: ["infantry"] },
        { tick: 600, units: ["scout-buggy"] },
        { tick: 1300, units: ["medium-tank"] },
      ],
    };
    const snap = snapshot({
      structures: economy,
      units: [unit(41, "infantry"), unit(43, "scout-buggy"), unit(47, "medium-tank")],
    });
    expect(launched(snap, shared, 1400, { launchedWaves: 1 })).toEqual([
      { type: "attackMove", unitIds: [47], x: 11, y: 57 },
    ]);
  });

  it("stocks the added composition of waves that share a tick", () => {
    const shared: EnemyConfig = {
      ...config,
      waves: [
        { tick: 600, units: ["infantry"] },
        { tick: 600, units: ["scout-buggy"] },
      ],
    };
    const snap = snapshot({
      structures: economy,
      units: [unit(46, "harvester", "harvesting"), unit(41, "infantry")],
    });
    expect(plan(snap, shared, 100)).toEqual([
      { type: "queueUnit", player: 2, producerId: 23, unitId: "scout-buggy" },
    ]);
  });

  it("orders waves given out of order when stocking", () => {
    const unordered: EnemyConfig = { ...config, waves: [...config.waves].reverse() };
    const snap = snapshot({ structures: economy, units: [unit(46, "harvester", "harvesting")] });
    expect(plan(snap, unordered, 100)).toEqual([
      { type: "queueUnit", player: 2, producerId: 22, unitId: "infantry" },
    ]);
  });

  it("launches the earliest wave first when waves are out of order", () => {
    const unordered: EnemyConfig = { ...config, waves: [...config.waves].reverse() };
    const snap = snapshot({
      structures: economy,
      units: [unit(41, "infantry"), unit(47, "medium-tank")],
    });
    expect(launched(snap, unordered, 1400, { launchedWaves: 1 })).toEqual([
      { type: "attackMove", unitIds: [47], x: 11, y: 57 },
    ]);
  });

  it("skips a wave entry that has no unit and still sends the rest", () => {
    const mixed: EnemyConfig = {
      ...config,
      waves: [{ tick: 600, units: ["scout-buggy", "infantry"] }],
    };
    const snap = snapshot({ structures: economy, units: [unit(41, "infantry")] });
    expect(launched(snap, mixed, 1200)).toEqual([
      { type: "attackMove", unitIds: [41], x: 11, y: 57 },
    ]);
  });

  it("does not stock for a build order that is unfinished even when a unit is affordable", () => {
    const longer: EnemyConfig = { ...config, buildOrder: [...config.buildOrder, "factory"] };
    const snap = snapshot({
      structures: built("power", "refinery", "barracks"),
      supplies: 60,
      units: [unit(46, "harvester", "harvesting")],
    });
    expect(plan(snap, longer, 100)).toEqual([]);
  });

  it("does not count busy units as stocked", () => {
    const snap = snapshot({
      structures: economy,
      units: [
        unit(46, "harvester", "harvesting"),
        unit(41, "infantry", "busy"),
        unit(42, "infantry"),
        unit(43, "scout-buggy", "busy"),
      ],
    });
    expect(plan(snap, config, 100)).toEqual([
      { type: "queueUnit", player: 2, producerId: 22, unitId: "infantry" },
    ]);
  });

  it("queues a unit when supplies exactly match its cost", () => {
    const snap = snapshot({
      structures: economy,
      supplies: 50,
      units: [unit(46, "harvester", "harvesting")],
    });
    expect(plan(snap, config, 100)).toEqual([
      { type: "queueUnit", player: 2, producerId: 22, unitId: "infantry" },
    ]);
  });

  it("queues at the first of several producers", () => {
    const snap = snapshot({
      structures: built("power", "refinery", "barracks", "barracks"),
      units: [unit(46, "harvester", "harvesting")],
    });
    expect(plan(snap, config, 100)).toEqual([
      { type: "queueUnit", player: 2, producerId: 22, unitId: "infantry" },
    ]);
  });

  it("targets the first of several visible yards", () => {
    const snap = snapshot({
      ...ready,
      visibleEnemyStructures: [
        { id: 3, defId: "power", x: 5, y: 6 },
        { id: 4, defId: "yard", x: 13, y: 59 },
        { id: 5, defId: "yard", x: 30, y: 31 },
      ],
    });
    expect(plan(snap, config, 600)).toContainEqual({
      type: "attackMove",
      unitIds: [41, 42, 43],
      x: 13,
      y: 59,
    });
  });

  it("counts idle units without a weapon as stocked and launches them", () => {
    const lifterConfig: EnemyConfig = {
      ...config,
      waves: [{ tick: 600, units: ["lifter"] }],
      structures: config.structures.map((s) =>
        s.id === "factory" ? { ...s, produces: [...s.produces, "lifter"] } : s,
      ),
      units: [...config.units, { id: "lifter", cost: 80, class: "vehicle" }],
    };
    const snap = snapshot({
      structures: economy,
      units: [unit(46, "harvester", "harvesting"), unit(49, "lifter")],
    });
    expect(plan(snap, lifterConfig, 100)).toEqual([]);
    expect(plan(snap, lifterConfig, 600)).toEqual([
      { type: "attackMove", unitIds: [49], x: 11, y: 57 },
    ]);
  });
});
