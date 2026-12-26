import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import type { EnemyConfig } from "../../src/ai/types";
import { built, config, snapshot, unit } from "./support/aiFixtures";

describe("build order", () => {
  it("queues the first entry when prerequisites and supplies allow", () => {
    expect(planEnemyCommands(snapshot(), config, 5)).toEqual([
      { type: "queueStructure", player: 2, structureId: "power" },
    ]);
  });

  it("queues when supplies exactly match the cost", () => {
    const commands = planEnemyCommands(snapshot({ supplies: 120 }), config, 5);
    expect(commands).toHaveLength(1);
  });

  it("requires every prerequisite, not just one", () => {
    const strict: EnemyConfig = {
      ...config,
      buildOrder: ["factory"],
      structures: config.structures.map((s) =>
        s.id === "factory" ? { ...s, requires: ["power", "barracks"] } : s,
      ),
    };
    expect(planEnemyCommands(snapshot({ structures: built("power") }), strict, 5)).toEqual([]);
  });

  it("waits when supplies are short", () => {
    expect(planEnemyCommands(snapshot({ supplies: 119 }), config, 5)).toEqual([]);
  });

  it("does not queue an entry already pending", () => {
    const snap = snapshot({ pendingStructures: ["power"] });
    expect(planEnemyCommands(snap, config, 5)).toEqual([]);
  });

  it("waits for the prerequisite structure to be built before the next entry", () => {
    const snap = snapshot({ pendingStructures: ["power"], structures: built() });
    expect(planEnemyCommands(snap, config, 5)).toEqual([]);
  });

  it("moves to the next entry once the previous one is built", () => {
    const snap = snapshot({ structures: built("power") });
    expect(planEnemyCommands(snap, config, 5)).toEqual([
      { type: "queueStructure", player: 2, structureId: "refinery" },
    ]);
  });

  it("counts repeated entries separately", () => {
    const twice: EnemyConfig = { ...config, buildOrder: ["power", "power"] };
    const snap = snapshot({ structures: built("power") });
    expect(planEnemyCommands(snap, twice, 5)).toEqual([
      { type: "queueStructure", player: 2, structureId: "power" },
    ]);
  });

  it("places a ready structure on its site", () => {
    const snap = snapshot({
      readyStructures: [{ id: 31, defId: "power" }],
      pendingStructures: ["power"],
      placementSites: { 31: { x: 79, y: 22 } },
    });
    expect(planEnemyCommands(snap, config, 5)).toEqual([
      { type: "placeStructure", player: 2, structureId: "power", x: 79, y: 22 },
    ]);
  });

  it("holds a ready structure that has no site", () => {
    const snap = snapshot({
      readyStructures: [{ id: 31, defId: "power" }],
      pendingStructures: ["power"],
    });
    expect(planEnemyCommands(snap, config, 5)).toEqual([]);
  });
});

describe("spending", () => {
  it("spends on a missing harvester before the build order", () => {
    const snap = snapshot({ structures: built("power", "factory") });
    expect(planEnemyCommands(snap, config, 5)).toEqual([
      { type: "queueUnit", player: 2, producerId: 21, unitId: "harvester" },
    ]);
  });

  it("spends on the build order before units when a producer exists", () => {
    const snap = snapshot({
      structures: built("power", "factory"),
      units: [unit(55, "harvester", "harvesting")],
    });
    expect(planEnemyCommands(snap, config, 100)).toEqual([
      { type: "queueStructure", player: 2, structureId: "refinery" },
    ]);
  });

  it("does not commit supplies already spent on a pending unit", () => {
    const snap = snapshot({
      structures: built("power", "refinery", "barracks", "factory"),
      units: [unit(46, "harvester", "harvesting")],
      supplies: 60,
      pendingUnits: ["infantry"],
    });
    expect(planEnemyCommands(snap, config, 100)).toEqual([]);
  });

  it("does not commit supplies already spent on a pending structure", () => {
    const snap = snapshot({
      structures: built("power"),
      units: [unit(46, "harvester", "harvesting")],
      supplies: 350,
      pendingStructures: ["refinery"],
    });
    expect(planEnemyCommands(snap, config, 5)).toEqual([]);
  });

  it("places each ready structure of the same kind on its own site", () => {
    const snap = snapshot({
      readyStructures: [
        { id: 31, defId: "power" },
        { id: 32, defId: "power" },
      ],
      pendingStructures: ["power", "power"],
      placementSites: { 31: { x: 79, y: 22 }, 32: { x: 75, y: 26 } },
    });
    expect(planEnemyCommands(snap, { ...config, buildOrder: [] }, 5)).toEqual([
      { type: "placeStructure", player: 2, structureId: "power", x: 79, y: 22 },
      { type: "placeStructure", player: 2, structureId: "power", x: 75, y: 26 },
    ]);
  });
});
