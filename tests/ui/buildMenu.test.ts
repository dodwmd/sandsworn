import { describe, expect, it } from "vitest";
import factionsJson from "../../src/data/factions.json";
import {
  FactionDefSchema,
  type FactionDef,
  type StructureDef,
  type UnitDef,
} from "../../src/data/schema";
import { buildMenuItems, type BuildMenuInput } from "../../src/ui/buildMenu";

const factions = FactionDefSchema.array().parse(factionsJson);

function faction(overrides: Partial<FactionDef> = {}): FactionDef {
  return {
    id: "f",
    name: "F",
    description: "",
    playStyle: "",
    color: "#112233",
    structures: [],
    units: [],
    modifiers: {},
    ...overrides,
  };
}

function structure(id: string, overrides: Partial<StructureDef> = {}): StructureDef {
  return {
    id,
    name: `S-${id}`,
    footprint: { w: 2, h: 3 },
    cost: 130,
    buildTime: 70,
    hp: 500,
    armour: "light",
    sight: 4000,
    power: 0,
    requires: [],
    function: "special",
    produces: [],
    ...overrides,
  };
}

function unit(id: string, overrides: Partial<UnitDef> = {}): UnitDef {
  return {
    id,
    name: `U-${id}`,
    class: "vehicle",
    cost: 170,
    buildTime: 60,
    hp: 300,
    armour: "light",
    speed: 1000,
    sight: 5000,
    producedBy: [],
    ...overrides,
  };
}

function input(overrides: Partial<BuildMenuInput> = {}): BuildMenuInput {
  return {
    faction: faction(),
    structures: [],
    units: [],
    ownedStructureIds: [],
    supplies: 1000,
    ...overrides,
  };
}

function rosterDefs(f: FactionDef): Pick<BuildMenuInput, "structures" | "units"> {
  return {
    structures: f.structures.map((id, i) => structure(id, { cost: 100 + i })),
    units: f.units.map((id, i) => unit(id, { cost: 200 + i })),
  };
}

function ids(options: Partial<BuildMenuInput>): string[] {
  return buildMenuItems(input(options)).map((item) => item.id);
}

describe("faction filtering", () => {
  const everything = factions.map(rosterDefs);
  const allStructures = everything.flatMap((r) => r.structures);
  const allUnits = everything.flatMap((r) => r.units);

  it.each(factions.map((f) => [f.id, f] as const))(
    "lists only the %s roster, structures then units",
    (_name, f) => {
      const items = buildMenuItems(
        input({ faction: f, structures: allStructures, units: allUnits }),
      );
      expect(items.map((i) => i.id)).toEqual([...f.structures, ...f.units]);
    },
  );

  it("excludes the other house exclusive items", () => {
    const a = factions.find((f) => f.id === "meridian");
    const b = factions.find((f) => f.id === "tessarine");
    if (a === undefined || b === undefined) throw new Error("need both houses");
    const listed = ids({ faction: a, structures: allStructures, units: allUnits });
    const exclusive = [...b.structures, ...b.units].filter(
      (id) => ![...a.structures, ...a.units].includes(id),
    );
    expect(exclusive.length).toBeGreaterThan(0);
    for (const id of exclusive) expect(listed).not.toContain(id);
  });

  it("carries name and cost from the definitions", () => {
    const items = buildMenuItems(
      input({
        faction: faction({ structures: ["a"], units: ["b"] }),
        structures: [structure("a", { name: "Alpha", cost: 123 })],
        units: [unit("b", { name: "Bravo", cost: 456 })],
      }),
    );
    expect(items).toMatchObject([
      { id: "a", name: "Alpha", cost: 123 },
      { id: "b", name: "Bravo", cost: 456 },
    ]);
  });
});

describe("ordering", () => {
  it("follows roster order, not definition order", () => {
    const result = ids({
      faction: faction({ structures: ["c", "a", "b"], units: ["z", "y"] }),
      structures: [structure("a"), structure("b"), structure("c")],
      units: [unit("y"), unit("z")],
    });
    expect(result).toEqual(["c", "a", "b", "z", "y"]);
  });

  it("is identical whatever order the definitions are supplied in", () => {
    const roster = faction({ structures: ["c", "a"], units: ["u", "v"] });
    const forward = input({
      faction: roster,
      structures: [structure("a"), structure("c")],
      units: [unit("u"), unit("v")],
    });
    const reversed = input({
      faction: roster,
      structures: [structure("c"), structure("a")],
      units: [unit("v"), unit("u")],
    });
    expect(buildMenuItems(reversed)).toEqual(buildMenuItems(forward));
  });

  it("lists a duplicated roster id once, at its first position", () => {
    const result = ids({
      faction: faction({ structures: ["a", "b", "a"], units: ["u", "u"] }),
      structures: [structure("a"), structure("b")],
      units: [unit("u")],
    });
    expect(result).toEqual(["a", "b", "u"]);
  });
});

describe("prerequisites", () => {
  const base = {
    faction: faction({ structures: ["yard", "power", "tower"], units: ["tank", "scout"] }),
    structures: [
      structure("yard"),
      structure("power", { requires: ["yard"] }),
      structure("tower", { requires: ["yard", "power"] }),
    ],
    units: [
      unit("tank", { producedBy: ["factory", "yard"] }),
      unit("scout", { producedBy: ["barracks"] }),
    ],
  };

  function enabledMap(owned: string[]): Record<string, boolean> {
    const items = buildMenuItems(input({ ...base, ownedStructureIds: owned }));
    return Object.fromEntries(items.map((i) => [i.id, i.enabled]));
  }

  it("disables everything with unmet prerequisites", () => {
    expect(enabledMap([])).toEqual({
      yard: true,
      power: false,
      tower: false,
      tank: false,
      scout: false,
    });
  });

  it("requires every structure in requires", () => {
    expect(enabledMap(["yard"])).toMatchObject({ power: true, tower: false });
    expect(enabledMap(["yard", "power"])).toMatchObject({ tower: true });
  });

  it("needs only one producer from producedBy", () => {
    expect(enabledMap(["yard"])).toMatchObject({ tank: true, scout: false });
    expect(enabledMap(["barracks"])).toMatchObject({ tank: false, scout: true });
  });

  it("disables a unit that no structure produces", () => {
    const items = buildMenuItems(
      input({ faction: faction({ units: ["u"] }), units: [unit("u", { producedBy: [] })] }),
    );
    expect(items[0]?.enabled).toBe(false);
  });
});

describe("affordability", () => {
  const withSupplies = (supplies: number): boolean[] =>
    buildMenuItems(
      input({
        faction: faction({ structures: ["a"], units: ["b"] }),
        structures: [structure("a", { cost: 130 })],
        units: [unit("b", { cost: 170, producedBy: ["yard"] })],
        ownedStructureIds: ["yard"],
        supplies,
      }),
    ).map((i) => i.enabled);

  it("is enabled when cost equals supplies", () => {
    expect(withSupplies(130)).toEqual([true, false]);
    expect(withSupplies(170)).toEqual([true, true]);
  });

  it("is disabled one below cost", () => {
    expect(withSupplies(129)).toEqual([false, false]);
    expect(withSupplies(169)).toEqual([true, false]);
  });

  it("requires both prerequisites and funds", () => {
    const items = buildMenuItems(
      input({
        faction: faction({ structures: ["a"] }),
        structures: [structure("a", { cost: 130, requires: ["yard"] })],
        supplies: 5000,
      }),
    );
    expect(items[0]?.enabled).toBe(false);
  });
});

describe("progress", () => {
  const progressOf = (value: number | undefined): number | undefined => {
    const progress = new Map<string, number>();
    if (value !== undefined) progress.set("a", value);
    return buildMenuItems(
      input({ faction: faction({ structures: ["a"] }), structures: [structure("a")], progress }),
    )[0]?.progress;
  };

  it("passes through values inside [0,1]", () => {
    expect(progressOf(0.37)).toBeCloseTo(0.37, 10);
    expect(progressOf(0)).toBe(0);
    expect(progressOf(1)).toBe(1);
  });

  it("clamps out-of-range values", () => {
    expect(progressOf(1.8)).toBe(1);
    expect(progressOf(-0.4)).toBe(0);
  });

  it("omits progress when absent or not a number", () => {
    expect(progressOf(undefined)).toBeUndefined();
    expect(progressOf(Number.NaN)).toBeUndefined();
  });

  it("omits progress when no map is given", () => {
    const items = buildMenuItems(
      input({ faction: faction({ structures: ["a"] }), structures: [structure("a")] }),
    );
    expect(items[0]).not.toHaveProperty("progress");
  });

  it("attaches progress to units too", () => {
    const items = buildMenuItems(
      input({
        faction: faction({ units: ["u"] }),
        units: [unit("u")],
        progress: new Map([["u", 0.6]]),
      }),
    );
    expect(items[0]?.progress).toBeCloseTo(0.6, 10);
  });
});

describe("robustness", () => {
  it("skips roster ids with no definition", () => {
    expect(
      ids({
        faction: faction({ structures: ["a", "ghost"], units: ["phantom", "u"] }),
        structures: [structure("a")],
        units: [unit("u")],
      }),
    ).toEqual(["a", "u"]);
  });

  it("applies structure factionOnly against the faction", () => {
    const result = ids({
      faction: faction({ id: "mine", structures: ["own", "theirs"] }),
      structures: [
        structure("own", { factionOnly: "mine" }),
        structure("theirs", { factionOnly: "other" }),
      ],
    });
    expect(result).toEqual(["own"]);
  });

  it("does not mutate its inputs", () => {
    const snapshot = input({
      faction: faction({ structures: ["b", "a"], units: ["u", "t"] }),
      structures: [structure("a", { requires: ["b"] }), structure("b")],
      units: [unit("u", { producedBy: ["a"] }), unit("t")],
      ownedStructureIds: ["b", "a-missing", "0"],
      progress: new Map([
        ["a", 3],
        ["u", -1],
      ]),
    });
    const copy = structuredClone(snapshot);
    buildMenuItems(snapshot);
    expect(snapshot).toEqual(copy);
    expect(snapshot.ownedStructureIds).toEqual(["b", "a-missing", "0"]);
    expect([...(snapshot.progress ?? [])]).toEqual([...(copy.progress ?? [])]);
    expect(snapshot.faction.units).toEqual(["u", "t"]);
  });
});
