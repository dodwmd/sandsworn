import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import type { EnemyConfig } from "../../src/ai/types";
import { built, config, snapshot, unit } from "./support/aiFixtures";

describe("harvesters", () => {
  const AFTER_WAVES = 5000;
  const economy = built("power", "refinery", "barracks", "factory");
  const base = { structures: economy, supplies: 1000 };

  it("queues a harvester at a producer when none exists", () => {
    const snap = snapshot(base);
    expect(planEnemyCommands(snap, config, AFTER_WAVES)).toContainEqual({
      type: "queueUnit",
      player: 2,
      producerId: 23,
      unitId: "harvester",
    });
  });

  it("does not queue a second harvester while one is pending", () => {
    const snap = snapshot({ ...base, pendingUnits: ["harvester"] });
    expect(planEnemyCommands(snap, config, AFTER_WAVES)).toEqual([]);
  });

  it("does not queue a harvester while one is mining", () => {
    const snap = snapshot({ ...base, units: [unit(40, "harvester", "harvesting")] });
    expect(planEnemyCommands(snap, config, AFTER_WAVES)).toEqual([]);
  });

  it("does not queue a harvester without a producer", () => {
    const snap = snapshot({ structures: built("power") });
    const types = planEnemyCommands(snap, config, AFTER_WAVES).map((c) => c.type);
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
    expect(planEnemyCommands(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [40], x: 74, y: 30 },
    ]);
  });

  it("leaves an idle harvester alone when no glint is known", () => {
    const snap = snapshot({ ...base, units: [unit(40, "harvester")] });
    expect(planEnemyCommands(snap, config, AFTER_WAVES)).toEqual([]);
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
    expect(planEnemyCommands(snap, config, AFTER_WAVES)).toEqual([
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
    expect(planEnemyCommands(snap, config, AFTER_WAVES)).toEqual([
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
    expect(planEnemyCommands(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [2], x: 75, y: 22 },
    ]);
  });

  it("does not redirect a harvester that is already mining or busy", () => {
    const snap = snapshot({
      ...base,
      units: [unit(40, "harvester", "harvesting"), unit(41, "harvester", "busy")],
      glintSites: [{ x: 74, y: 30 }],
    });
    expect(planEnemyCommands(snap, config, AFTER_WAVES)).toEqual([]);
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
    expect(planEnemyCommands(snap, config, AFTER_WAVES)).toEqual([
      { type: "harvest", unitIds: [2], x: 74, y: 22 },
    ]);
  });

  describe("with a harvester whose id differs from its class", () => {
    const hauler: EnemyConfig = {
      ...config,
      units: config.units.map((u) => (u.class === "harvester" ? { ...u, id: "sand-hauler" } : u)),
      structures: config.structures.map((s) =>
        s.id === "factory" ? { ...s, produces: ["scout-buggy", "sand-hauler"] } : s,
      ),
    };

    it("queues the harvester by its own id", () => {
      expect(planEnemyCommands(snapshot(base), hauler, AFTER_WAVES)).toEqual([
        { type: "queueUnit", player: 2, producerId: 23, unitId: "sand-hauler" },
      ]);
    });

    it("does not queue another while one is pending or alive", () => {
      const pending = snapshot({ ...base, pendingUnits: ["sand-hauler"] });
      expect(planEnemyCommands(pending, hauler, AFTER_WAVES)).toEqual([]);
      const alive = snapshot({ ...base, units: [unit(40, "sand-hauler", "harvesting")] });
      expect(planEnemyCommands(alive, hauler, AFTER_WAVES)).toEqual([]);
    });

    it("sends an idle one to a glint", () => {
      const snap = snapshot({
        ...base,
        units: [unit(40, "sand-hauler")],
        glintSites: [{ x: 74, y: 30 }],
      });
      expect(planEnemyCommands(snap, hauler, AFTER_WAVES)).toEqual([
        { type: "harvest", unitIds: [40], x: 74, y: 30 },
      ]);
    });
  });
});
