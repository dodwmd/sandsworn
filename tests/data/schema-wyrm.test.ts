import { describe, expect, it } from "vitest";
import units from "../../src/data/units.json";
import { rawGameContent } from "../../src/data/content";
import { MAX_HP } from "../../src/data/limits";
import { loadGameData } from "../../src/data/loader";
import { UnitDefSchema, type UnitDef } from "../../src/data/schema";
import { createDefLookup } from "../../src/sim/defs";
import { defSpeedTable } from "../../src/sim/unitSpeeds";
import { wyrmParamsOf, wyrmTable } from "../../src/sim/wyrm/wyrmParams";

const unit: UnitDef = {
  id: "scout",
  name: "Scout",
  class: "vehicle",
  cost: 100,
  buildTime: 50,
  hp: 80,
  armour: "light",
  speed: 250,
  sight: 6000,
  producedBy: ["factory"],
};

const wyrmUnit: UnitDef = {
  id: "sandwyrm",
  name: "Sandwyrm",
  class: "worm",
  cost: 0,
  buildTime: 0,
  hp: 3000,
  armour: "light",
  speed: 0,
  sight: 20000,
  wyrm: {
    roamSpeed: 400,
    huntSpeed: 900,
    huntRange: 20000,
    devourRange: 1500,
    roamRadius: 8000,
    devourCooldown: 100,
    submergeTicks: 600,
    respawnMinPlayerDistance: 24,
  },
  producedBy: [],
};

function failingPaths(value: unknown): string[] {
  const result = UnitDefSchema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
}

function withWyrm(patch: Partial<NonNullable<UnitDef["wyrm"]>>): UnitDef {
  return { ...wyrmUnit, wyrm: { ...(wyrmUnit.wyrm as object), ...patch } as UnitDef["wyrm"] };
}

describe("wyrm behavior", () => {
  it("parses the sample unchanged", () => {
    expect(UnitDefSchema.parse(wyrmUnit)).toEqual(wyrmUnit);
  });

  it.each(["devourCooldown", "submergeTicks", "respawnMinPlayerDistance"])(
    "rejects a wyrm block without a %s",
    (key) => {
      const wyrm: object = { ...wyrmUnit.wyrm };
      Reflect.deleteProperty(wyrm, key);
      expect(failingPaths({ ...wyrmUnit, wyrm })).toContain(`wyrm.${key}`);
    },
  );

  it("rejects unknown keys in the block", () => {
    const wyrm = { ...wyrmUnit.wyrm, typo: 1 };
    expect(UnitDefSchema.safeParse({ ...wyrmUnit, wyrm }).success).toBe(false);
  });

  it.each([
    "roamSpeed",
    "huntSpeed",
    "huntRange",
    "devourRange",
    "roamRadius",
    "devourCooldown",
    "submergeTicks",
    "respawnMinPlayerDistance",
  ])("rejects a float %s", (key) => {
    const wyrm = { ...wyrmUnit.wyrm, [key]: 1500.5 };
    expect(failingPaths({ ...wyrmUnit, wyrm })).toContain(`wyrm.${key}`);
  });

  const rejectedBounds: [string, UnitDef][] = [
    ["roamSpeed 0", withWyrm({ roamSpeed: 0 })],
    ["roamSpeed over one tile per tick", withWyrm({ roamSpeed: 1001 })],
    ["huntSpeed 0", withWyrm({ huntSpeed: 0 })],
    ["huntSpeed over one tile per tick", withWyrm({ huntSpeed: 1001 })],
    ["huntRange 0", withWyrm({ huntRange: 0 })],
    ["huntRange under one tile", withWyrm({ huntRange: 999 })],
    ["huntRange over the maximum", withWyrm({ huntRange: 100_001 })],
    ["negative devourRange", withWyrm({ devourRange: -1 })],
    ["devourRange over the maximum", withWyrm({ devourRange: 10_001 })],
    ["roamRadius under one tile", withWyrm({ roamRadius: 999 })],
    ["roamRadius over the maximum", withWyrm({ roamRadius: 100_001 })],
    ["devourCooldown 0", withWyrm({ devourCooldown: 0 })],
    ["devourCooldown over the maximum", withWyrm({ devourCooldown: 12_001 })],
    ["submergeTicks 0", withWyrm({ submergeTicks: 0 })],
    ["submergeTicks over the maximum", withWyrm({ submergeTicks: 12_001 })],
    ["negative respawnMinPlayerDistance", withWyrm({ respawnMinPlayerDistance: -1 })],
    [
      "respawnMinPlayerDistance over the largest map side",
      withWyrm({ respawnMinPlayerDistance: 1025 }),
    ],
  ];

  it.each(rejectedBounds)("rejects %s", (_name, def) => {
    expect(UnitDefSchema.safeParse(def).success).toBe(false);
  });

  it("accepts every bound exactly", () => {
    const edges = [
      {
        roamSpeed: 1,
        huntSpeed: 1000,
        huntRange: 1000,
        devourRange: 0,
        roamRadius: 1000,
        devourCooldown: 1,
        submergeTicks: 1,
        respawnMinPlayerDistance: 0,
      },
      {
        roamSpeed: 1000,
        huntSpeed: 1,
        huntRange: 100_000,
        devourRange: 10_000,
        roamRadius: 100_000,
        devourCooldown: 12_000,
        submergeTicks: 12_000,
        respawnMinPlayerDistance: 1024,
      },
    ];
    for (const edge of edges) expect(UnitDefSchema.safeParse(withWyrm(edge)).success).toBe(true);
  });

  const { wyrm, ...withoutWyrm } = wyrmUnit;
  const combinations: [string, object, boolean][] = [
    ["worm with a wyrm block", wyrmUnit, true],
    ["worm without a wyrm block", withoutWyrm, false],
    ["vehicle with a wyrm block", { ...unit, wyrm }, false],
    ["vehicle without a wyrm block", unit, true],
  ];

  it.each(combinations)("%s", (_name, def, accepted) => {
    expect(UnitDefSchema.safeParse(def).success).toBe(accepted);
  });

  it("reports the missing or stray block on the wyrm path", () => {
    expect(failingPaths(withoutWyrm)).toContain("wyrm");
    expect(failingPaths({ ...unit, wyrm })).toContain("wyrm");
  });
});

const WYRM_HP_FACTOR = 50;
type Shipped = ReturnType<typeof loadGameData>;
let shippedCache: Shipped | undefined;

function shipped(): Shipped {
  shippedCache ??= loadGameData(rawGameContent);
  return shippedCache;
}

function highestOtherHp(): number {
  const data = shipped();
  const others = [
    ...[...data.units.values()].filter((entry) => entry.class !== "worm"),
    ...data.structures.values(),
  ];
  return Math.max(...others.map((entry) => entry.hp));
}

describe("wyrm hit points", () => {
  it("are 50 times the highest hit points of any other unit or structure", () => {
    const wyrms = [...shipped().units.values()].filter((entry) => entry.class === "worm");
    expect(wyrms.length).toBeGreaterThan(0);
    for (const wyrm of wyrms) expect(wyrm.hp, wyrm.id).toBe(WYRM_HP_FACTOR * highestOtherHp());
  });

  it("stay within the validated hit point limit", () => {
    expect(WYRM_HP_FACTOR * highestOtherHp()).toBeLessThanOrEqual(MAX_HP);
  });
});

const PER_MILLE = 1000;

interface SpeedFacts {
  sandwyrm: NonNullable<UnitDef["wyrm"]>;
  slowestHouseModifier: number;
  movers: UnitDef[];
}

function speedFacts(): SpeedFacts {
  const data = shipped();
  const sandwyrm = data.units.get("sandwyrm")?.wyrm;
  if (!sandwyrm) throw new Error("shipped data has no sandwyrm");
  const houses = [...data.factions.values()];
  const slowestHouseModifier = Math.min(...houses.map((house) => house.modifiers.unitSpeed));
  const movers = [...data.units.values()].filter((entry) => entry.class !== "worm");
  return { sandwyrm, slowestHouseModifier, movers };
}

describe("sandwyrm speed in the unit speed scale", () => {
  it("turns the same thousandths into the same fixed-point speed for a unit and a wyrm", () => {
    const { sandwyrm } = speedFacts();
    const data = shipped();
    const harvester = data.units.get("harvester");
    if (!harvester) throw new Error("shipped data has no harvester");
    const tables = {
      ...data,
      units: new Map(data.units).set("harvester", { ...harvester, speed: sandwyrm.huntSpeed }),
    };
    const lookup = createDefLookup(tables);
    const unitSpeed = defSpeedTable(tables, lookup)[lookup.unit("harvester")?.index ?? -1];
    const wyrmSpeed = wyrmParamsOf(wyrmTable(tables), lookup.unit("sandwyrm")?.index ?? -1);
    expect(unitSpeed).toBeGreaterThan(0);
    expect(wyrmSpeed?.huntSpeed).toBe(unitSpeed);
  });

  it("hunts slower than every unit", () => {
    const { sandwyrm, movers } = speedFacts();
    for (const mover of movers) expect(sandwyrm.huntSpeed, mover.id).toBeLessThan(mover.speed);
  });

  it("hunts slower than every unit at the slowest house speed modifier", () => {
    const { sandwyrm, movers, slowestHouseModifier } = speedFacts();
    for (const mover of movers) {
      const slowed = (mover.speed * slowestHouseModifier) / PER_MILLE;
      expect(sandwyrm.huntSpeed, mover.id).toBeLessThan(slowed);
    }
  });

  it("roams no faster than it hunts", () => {
    const { sandwyrm } = speedFacts();
    expect(sandwyrm.roamSpeed).toBeLessThanOrEqual(sandwyrm.huntSpeed);
  });
});

type SubmergeField = "submergeTicks" | "respawnMinPlayerDistance";

function contentWith(field: SubmergeField, value: number): unknown {
  const patched = units.map((entry) =>
    entry.id === "sandwyrm" && entry.wyrm
      ? { ...entry, wyrm: { ...entry.wyrm, [field]: value } }
      : entry,
  );
  return { ...(rawGameContent as object), units: patched };
}

const bounds: readonly [SubmergeField, number, number][] = [
  ["submergeTicks", 1, 12_000],
  ["respawnMinPlayerDistance", 0, 1024],
];

describe("loading the wyrm submerge fields", () => {
  it.each(bounds)("accepts %s at both bounds", (field, low, high) => {
    for (const value of [low, high]) {
      const loaded = loadGameData(contentWith(field, value));
      expect(loaded.units.get("sandwyrm")?.wyrm?.[field]).toBe(value);
    }
  });

  it.each(bounds)("rejects %s one past each bound", (field, low, high) => {
    for (const value of [low - 1, high + 1]) {
      expect(() => loadGameData(contentWith(field, value))).toThrow(field);
    }
  });
});
