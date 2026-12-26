import { describe, expect, it } from "vitest";
import type { EnemyConfig } from "../../src/ai/types";
import { built, config, pending, snapshot, unit, plan } from "./support/aiFixtures";

describe("build order", () => {
  it("queues the first entry when prerequisites and supplies allow", () => {
    expect(plan(snapshot(), config, 5)).toEqual([
      { type: "queueStructure", player: 2, structureId: "power" },
    ]);
  });

  it("queues when supplies exactly match the cost", () => {
    const commands = plan(snapshot({ supplies: 120 }), config, 5);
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
    expect(plan(snapshot({ structures: built("power") }), strict, 5)).toEqual([]);
  });

  it("waits when supplies are short", () => {
    expect(plan(snapshot({ supplies: 119 }), config, 5)).toEqual([]);
  });

  it("does not queue an entry already pending", () => {
    const snap = snapshot({ pendingStructures: [pending("power")] });
    expect(plan(snap, config, 5)).toEqual([]);
  });

  it("waits for the prerequisite structure to be built before the next entry", () => {
    const snap = snapshot({ pendingStructures: [pending("power")], structures: built() });
    expect(plan(snap, config, 5)).toEqual([]);
  });

  it("moves to the next entry once the previous one is built", () => {
    const snap = snapshot({ structures: built("power") });
    expect(plan(snap, config, 5)).toEqual([
      { type: "queueStructure", player: 2, structureId: "refinery" },
    ]);
  });

  it("counts repeated entries separately", () => {
    const twice: EnemyConfig = { ...config, buildOrder: ["power", "power"] };
    const snap = snapshot({ structures: built("power") });
    expect(plan(snap, twice, 5)).toEqual([
      { type: "queueStructure", player: 2, structureId: "power" },
    ]);
  });

  it("places a ready structure on its site", () => {
    const snap = snapshot({
      readyStructures: [{ id: 31, defId: "power" }],
      pendingStructures: [pending("power")],
      placementSites: { 31: { x: 79, y: 22 } },
    });
    expect(plan(snap, config, 5)).toEqual([
      { type: "placeStructure", player: 2, structureId: "power", x: 79, y: 22 },
    ]);
  });

  it("holds a ready structure that has no site", () => {
    const snap = snapshot({
      readyStructures: [{ id: 31, defId: "power" }],
      pendingStructures: [pending("power")],
    });
    expect(plan(snap, config, 5)).toEqual([]);
  });
});

describe("spending", () => {
  it("spends on a missing harvester before the build order", () => {
    const snap = snapshot({ structures: built("power", "factory") });
    expect(plan(snap, config, 5)).toEqual([
      { type: "queueUnit", player: 2, producerId: 21, unitId: "harvester" },
    ]);
  });

  it("spends on the build order before units when a producer exists", () => {
    const snap = snapshot({
      structures: built("power", "factory"),
      units: [unit(55, "harvester", "harvesting")],
    });
    expect(plan(snap, config, 100)).toEqual([
      { type: "queueStructure", player: 2, structureId: "refinery" },
    ]);
  });

  it("reserves only the remaining cost of a pending unit", () => {
    const base = {
      structures: built("power", "refinery", "barracks", "factory"),
      units: [unit(46, "harvester", "harvesting")],
    };
    const short = snapshot({ ...base, supplies: 99, pendingUnits: [pending("infantry", 50)] });
    expect(plan(short, config, 100)).toEqual([]);
    const enough = snapshot({ ...base, supplies: 100, pendingUnits: [pending("infantry", 50)] });
    expect(plan(enough, config, 100)).toHaveLength(1);
  });

  it("reserves only the remaining cost of a pending structure", () => {
    const base = { structures: built("power"), units: [unit(46, "harvester", "harvesting")] };
    const short = snapshot({
      ...base,
      supplies: 399,
      pendingStructures: [pending("refinery", 200)],
    });
    expect(plan(short, config, 5)).toEqual([]);
    const enough = snapshot({
      ...base,
      supplies: 400,
      pendingStructures: [pending("refinery", 200)],
    });
    expect(plan(enough, { ...config, buildOrder: ["refinery", "barracks"] }, 5)).toEqual([
      { type: "queueStructure", player: 2, structureId: "barracks" },
    ]);
  });

  it("does not charge a ready structure that is fully paid", () => {
    const snap = snapshot({
      structures: built("power"),
      units: [unit(46, "harvester", "harvesting")],
      supplies: 250,
      pendingStructures: [pending("refinery", 0)],
      readyStructures: [{ id: 31, defId: "refinery" }],
    });
    expect(plan(snap, { ...config, buildOrder: ["power", "refinery", "barracks"] }, 5)).toEqual([
      { type: "queueStructure", player: 2, structureId: "barracks" },
    ]);
  });

  it("sums the remaining cost of several in-flight items", () => {
    const base = {
      structures: built("power", "factory"),
      units: [unit(46, "harvester", "harvesting")],
      pendingStructures: [pending("barracks", 120), pending("refinery", 0)],
      pendingUnits: [pending("infantry", 30), pending("scout-buggy", 90)],
    };
    const config2 = { ...config, buildOrder: ["power", "power"] };
    const short = snapshot({ ...base, supplies: 359 });
    expect(plan(short, config2, 5)).toEqual([]);
    const enough = snapshot({ ...base, supplies: 360 });
    expect(plan(enough, config2, 5)).toEqual([
      { type: "queueStructure", player: 2, structureId: "power" },
    ]);
  });

  it("places each ready structure of the same kind on its own site", () => {
    const snap = snapshot({
      readyStructures: [
        { id: 31, defId: "power" },
        { id: 32, defId: "power" },
      ],
      pendingStructures: [pending("power"), pending("power")],
      placementSites: { 31: { x: 79, y: 22 }, 32: { x: 75, y: 26 } },
    });
    expect(plan(snap, { ...config, buildOrder: [] }, 5)).toEqual([
      { type: "placeStructure", player: 2, structureId: "power", x: 79, y: 22 },
      { type: "placeStructure", player: 2, structureId: "power", x: 75, y: 26 },
    ]);
  });
});
