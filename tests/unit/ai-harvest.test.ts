import { describe, expect, it } from "vitest";
import { planHarvestOrders } from "../../src/ai/harvesting";
import type { EnemyConfig } from "../../src/ai/types";
import { built, config, pending, snapshot, unit, plan as planFrom } from "./support/aiFixtures";

const ALL_WAVES_LAUNCHED = { launchedWaves: 2 };
const plan: typeof planFrom = (snap, cfg, tick) => planFrom(snap, cfg, tick, ALL_WAVES_LAUNCHED);

function moveToIndex(units: EnemyConfig["units"], id: string, index: number): EnemyConfig["units"] {
  const rest = units.filter((u) => u.id !== id);
  const moved = units.filter((u) => u.id === id);
  return [...rest.slice(0, index), ...moved, ...rest.slice(index)];
}

describe("harvesters", () => {
  const AFTER_WAVES = 5000;
  const economy = built("power", "refinery", "barracks", "factory");
  const base = { structures: economy, supplies: 1000 };

  it("queues a harvester at a producer when none exists", () => {
    const snap = snapshot(base);
    expect(plan(snap, config, AFTER_WAVES)).toContainEqual({
      type: "queueUnit",
      player: 2,
      producerId: 23,
      unitId: "harvester",
    });
  });

  it("does not queue a second harvester while one is pending", () => {
    const snap = snapshot({ ...base, pendingUnits: [pending("harvester")] });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([]);
  });

  it("does not queue a harvester while one is mining", () => {
    const snap = snapshot({ ...base, units: [unit(40, "harvester", "harvesting")] });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([]);
  });

  it("does not queue a harvester without a producer", () => {
    const snap = snapshot({ structures: built("power") });
    const types = plan(snap, config, AFTER_WAVES).map((c) => c.type);
    expect(types).not.toContain("queueUnit");
  });

  it("sends an idle harvester to the nearest known glint", () => {
    const snap = snapshot({
      ...base,
      units: [unit(40, "harvester")],
      glintSites: [
        { x: 10, y: 60 },
        { x: 74, y: 30 },
      ],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [40], x: 74, y: 30 },
    ]);
  });

  it("leaves an idle harvester alone when no glint is known", () => {
    const snap = snapshot({ ...base, units: [unit(40, "harvester")] });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([]);
  });

  it("picks the nearest glint when it is listed first", () => {
    const snap = snapshot({
      ...base,
      units: [unit(2, "harvester")],
      glintSites: [
        { x: 73, y: 24 },
        { x: 90, y: 40 },
        { x: 10, y: 60 },
      ],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [2], x: 73, y: 24 },
    ]);
  });

  it("separates glints that differ only in y", () => {
    const snap = snapshot({
      ...base,
      units: [unit(2, "harvester")],
      glintSites: [
        { x: 72, y: 40 },
        { x: 72, y: 30 },
        { x: 72, y: 26 },
        { x: 72, y: 35 },
      ],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [2], x: 72, y: 26 },
    ]);
  });

  it("separates glints that differ only in x", () => {
    const snap = snapshot({
      ...base,
      units: [unit(2, "harvester")],
      glintSites: [
        { x: 90, y: 22 },
        { x: 75, y: 22 },
      ],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [2], x: 75, y: 22 },
    ]);
  });

  it("does not redirect a harvester that is already mining or busy", () => {
    const snap = snapshot({
      ...base,
      units: [unit(40, "harvester", "harvesting"), unit(41, "harvester", "busy")],
      glintSites: [{ x: 74, y: 30 }],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([]);
  });

  it("takes the first glint on an equal distance", () => {
    const snap = snapshot({
      ...base,
      units: [unit(2, "harvester")],
      glintSites: [
        { x: 74, y: 22 },
        { x: 70, y: 22 },
      ],
    });
    expect(plan(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [2], x: 74, y: 22 },
    ]);
  });

  describe.each([0, 1])("with a renamed harvester at index %i and another unit last", (index) => {
    const renamed = config.units.map((u) =>
      u.class === "harvester" ? { ...u, id: "sand-hauler" } : u,
    );
    const hauler: EnemyConfig = {
      ...config,
      units: moveToIndex(renamed, "sand-hauler", index),
      structures: config.structures.map((s) =>
        s.id === "factory" ? { ...s, produces: ["scout-buggy", "sand-hauler"] } : s,
      ),
    };

    it("queues the harvester by its own id", () => {
      expect(plan(snapshot(base), hauler, AFTER_WAVES)).toEqual([
        { type: "queueUnit", player: 2, producerId: 23, unitId: "sand-hauler" },
      ]);
    });

    it("does not queue another while one is pending or alive", () => {
      const queued = snapshot({ ...base, pendingUnits: [pending("sand-hauler")] });
      expect(plan(queued, hauler, AFTER_WAVES)).toEqual([]);
      const alive = snapshot({ ...base, units: [unit(40, "sand-hauler", "harvesting")] });
      expect(plan(alive, hauler, AFTER_WAVES)).toEqual([]);
    });

    it("sends an idle one to a glint", () => {
      const snap = snapshot({
        ...base,
        units: [unit(40, "sand-hauler")],
        glintSites: [{ x: 74, y: 30 }],
      });
      expect(plan(snap, hauler, AFTER_WAVES)).toEqual([
        { type: "harvest", unitIds: [40], x: 74, y: 30 },
      ]);
    });
  });

  describe("only harvesters get harvest orders", () => {
    const glintSites = [{ x: 74, y: 30 }];
    const renamed: EnemyConfig = {
      ...config,
      units: config.units.map((u) => (u.class === "harvester" ? { ...u, id: "sand-hauler" } : u)),
    };

    it("orders only the idle harvester when an idle infantry is present", () => {
      const snap = snapshot({
        ...base,
        units: [unit(30, "infantry"), unit(40, "harvester")],
        glintSites,
      });
      const expected = [{ type: "harvest", unitIds: [40], x: 74, y: 30 }];
      expect(planHarvestOrders(snap, config)).toEqual(expected);
      const harvestIds = plan(snap, config, AFTER_WAVES)
        .filter((c) => c.type === "harvest")
        .flatMap((c) => ("unitIds" in c ? c.unitIds : []));
      expect(harvestIds).toEqual([40]);
    });

    it("gives no harvest order to an idle infantry alone", () => {
      const snap = snapshot({ ...base, units: [unit(30, "infantry")], glintSites });
      expect(planHarvestOrders(snap, config)).toEqual([]);
    });

    it("gives no order to a non-idle harvester next to an idle infantry", () => {
      const snap = snapshot({
        ...base,
        units: [unit(30, "infantry"), unit(40, "harvester", "harvesting")],
        glintSites,
      });
      expect(planHarvestOrders(snap, config)).toEqual([]);
    });

    it("finds the harvester by class when its id differs from the class name", () => {
      const snap = snapshot({
        ...base,
        units: [unit(30, "infantry"), unit(40, "sand-hauler"), unit(41, "harvester")],
        glintSites,
      });
      expect(planHarvestOrders(snap, renamed)).toEqual([
        { type: "harvest", unitIds: [40], x: 74, y: 30 },
      ]);
    });
  });
});
