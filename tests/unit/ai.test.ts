import { describe, expect, it } from "vitest";
import { planEnemyCommands } from "../../src/ai/enemy";
import type { AiSnapshot, EnemyConfig, OwnedStructure, OwnedUnit } from "../../src/ai/types";

const config: EnemyConfig = {
  buildOrder: ["power", "refinery", "barracks"],
  waves: [
    { tick: 600, units: ["infantry", "infantry", "scout-buggy"] },
    { tick: 1300, units: ["medium-tank"] },
  ],
  structures: [
    { id: "yard", cost: 0, requires: [], function: "yard", produces: [] },
    { id: "power", cost: 120, requires: ["yard"], function: "power", produces: [] },
    { id: "refinery", cost: 300, requires: ["power"], function: "refinery", produces: [] },
    {
      id: "barracks",
      cost: 200,
      requires: ["power"],
      function: "barracks",
      produces: ["infantry"],
    },
    {
      id: "factory",
      cost: 400,
      requires: ["refinery"],
      function: "factory",
      produces: ["scout-buggy", "harvester", "medium-tank"],
    },
  ],
  units: [
    {
      id: "infantry",
      cost: 50,
      class: "infantry",
      weapon: { damage: 5, range: 3000, cooldown: 10, targets: "ground" },
    },
    {
      id: "scout-buggy",
      cost: 90,
      class: "vehicle",
      weapon: { damage: 4, range: 4000, cooldown: 8, targets: "ground" },
    },
    {
      id: "medium-tank",
      cost: 250,
      class: "vehicle",
      weapon: { damage: 20, range: 5000, cooldown: 30, targets: "ground" },
    },
    { id: "harvester", cost: 150, class: "harvester" },
  ],
  attackTarget: { x: 11, y: 57 },
};

function snapshot(overrides: Partial<AiSnapshot> = {}): AiSnapshot {
  return {
    player: 2,
    supplies: 1000,
    structures: [{ id: 7, defId: "yard", x: 83, y: 14 }],
    units: [],
    pendingStructures: [],
    readyStructures: [],
    pendingUnits: [],
    placementSites: {},
    glintSites: [],
    visibleEnemyStructures: [],
    ...overrides,
  };
}

function unit(id: number, defId: string, activity: OwnedUnit["activity"] = "idle"): OwnedUnit {
  return { id, defId, x: 70 + id, y: 20 + id, activity };
}

const built = (...defIds: string[]): OwnedStructure[] => [
  { id: 7, defId: "yard", x: 83, y: 14 },
  ...defIds.map((defId, i) => ({ id: 20 + i, defId, x: 80 - i, y: 17 + i })),
];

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
      readyStructures: ["power"],
      pendingStructures: ["power"],
      placementSites: { power: { x: 79, y: 22 } },
    });
    expect(planEnemyCommands(snap, config, 5)).toEqual([
      { type: "placeStructure", player: 2, structureId: "power", x: 79, y: 22 },
    ]);
  });

  it("holds a ready structure that has no site", () => {
    const snap = snapshot({ readyStructures: ["power"], pendingStructures: ["power"] });
    expect(planEnemyCommands(snap, config, 5)).toEqual([]);
  });
});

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
});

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
    expect(planEnemyCommands(snap, config, 600)).toEqual([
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
    expect(planEnemyCommands(snap, config, 600)).toEqual([
      { type: "attackMove", unitIds: [41, 42, 43], x: 13, y: 59 },
    ]);
  });

  it("sends a smaller force when units are missing", () => {
    const snap = snapshot({ ...ready, units: [unit(41, "infantry")] });
    const commands = planEnemyCommands(snap, config, 600);
    expect(commands).toContainEqual({ type: "attackMove", unitIds: [41], x: 11, y: 57 });
  });

  it("does not launch before or after the wave tick", () => {
    const snap = snapshot(ready);
    expect(planEnemyCommands(snap, config, 599)).toEqual([]);
    const types = planEnemyCommands(snap, config, 601).map((c) => c.type);
    expect(types).not.toContain("attackMove");
  });

  it("stocks the next wave once the build order is done", () => {
    const snap = snapshot({
      structures: economy,
      units: [unit(46, "harvester", "harvesting"), unit(41, "infantry")],
    });
    expect(planEnemyCommands(snap, config, 100)).toEqual([
      { type: "queueUnit", player: 2, producerId: 22, unitId: "infantry" },
    ]);
  });

  it("does not stock while the build order is unfinished", () => {
    const snap = snapshot({
      structures: built("power"),
      units: [unit(46, "harvester", "harvesting")],
    });
    const types = planEnemyCommands(snap, config, 100).map((c) => c.type);
    expect(types).not.toContain("queueUnit");
  });

  it("does not stock units already pending", () => {
    const snap = snapshot({
      structures: economy,
      units: [unit(46, "harvester", "harvesting")],
      pendingUnits: ["infantry", "infantry", "scout-buggy"],
    });
    expect(planEnemyCommands(snap, config, 100)).toEqual([]);
  });

  it("stocks the following wave after the first has passed", () => {
    const snap = snapshot({ structures: economy, units: [unit(46, "harvester", "harvesting")] });
    expect(planEnemyCommands(snap, config, 700)).toEqual([
      { type: "queueUnit", player: 2, producerId: 23, unitId: "medium-tank" },
    ]);
  });

  it("waits for supplies before stocking", () => {
    const snap = snapshot({
      structures: economy,
      supplies: 49,
      units: [unit(46, "harvester", "harvesting")],
    });
    expect(planEnemyCommands(snap, config, 100)).toEqual([]);
  });
});

describe("contract and determinism", () => {
  it("emits only plain serialisable contract commands", () => {
    const snap = snapshot({
      structures: built("power", "refinery", "barracks", "factory"),
      units: [unit(41, "infantry")],
    });
    const commands = planEnemyCommands(snap, config, 600);
    expect(JSON.parse(JSON.stringify(commands))).toEqual(commands);
  });

  it("does not mutate its inputs", () => {
    const snap = snapshot({ structures: built("power") });
    const before = JSON.stringify([snap, config]);
    planEnemyCommands(snap, config, 600);
    expect(JSON.stringify([snap, config])).toBe(before);
  });

  it("returns the same commands for the same inputs", () => {
    const snap = snapshot({
      structures: built("power", "refinery"),
      units: [unit(41, "infantry")],
    });
    expect(planEnemyCommands(snap, config, 600)).toEqual(planEnemyCommands(snap, config, 600));
  });

  it("never targets anything outside the snapshot", () => {
    const snap = snapshot({
      structures: built("power", "refinery", "barracks", "factory"),
      units: [unit(41, "infantry")],
      visibleEnemyStructures: [],
    });
    const attacks = planEnemyCommands(snap, config, 600).filter((c) => c.type === "attackMove");
    expect(attacks).toEqual([{ type: "attackMove", unitIds: [41], ...config.attackTarget }]);
  });
});
