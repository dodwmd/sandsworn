import { describe, expect, it } from "vitest";
import { loadGameData, type GameData } from "../../src/data/loader";
import { enemyBuildOrder } from "../../src/data/enemyPlan";
import type { LevelDef, StructureDef, UnitDef } from "../../src/data/schema";
import { cheapestPathToUnit, fitsWithMargin, lowestPowerAtConsumer, totalCost } from "./buildPath";
import { DEF_ID_PATTERN } from "../../src/shared/def-id";
import { TICKS_PER_SECOND } from "../../src/shared/tickRate";
import { findFranchiseTerms } from "./franchiseTerms";
import { SHARED_STRUCTURES, SHARED_UNITS, UNIQUE_IDS, WILD_UNITS } from "./roster";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";

const WEAPONLESS_CLASSES = ["harvester", "air", "worm"];
const HOUSES = ["meridian", "tessarine"];

const data: GameData = loadGameData({
  factions,
  structures,
  units,
  levels: [levels],
  story,
});

const level01 = (): LevelDef => {
  const found = data.levels.get("level-01");
  if (!found) throw new Error("missing level-01");
  return found;
};

const structure = (id: string): StructureDef => {
  const found = data.structures.get(id);
  if (!found) throw new Error(`missing structure ${id}`);
  return found;
};
const unit = (id: string): UnitDef => {
  const found = data.units.get(id);
  if (!found) throw new Error(`missing unit ${id}`);
  return found;
};
const sorted = (ids: Iterable<string>): string[] => [...ids].sort((a, b) => a.localeCompare(b));

describe("structures.json and units.json through loadGameData", () => {
  it("defines exactly the shared, house-unique and wild defs", () => {
    const uniques = Object.values(UNIQUE_IDS).flat();
    const isStructure = (id: string): boolean => data.structures.has(id);
    const expected = [...SHARED_STRUCTURES, ...SHARED_UNITS, ...uniques, ...WILD_UNITS];
    expect(sorted([...data.structures.keys(), ...data.units.keys()])).toEqual(sorted(expected));
    expect(expected.filter(isStructure)).toHaveLength(data.structures.size);
  });

  it("lists every structure and unit in some house roster except the wild sandwyrm", () => {
    const rostered = new Set(
      [...data.factions.values()].flatMap((f) => [...f.structures, ...f.units]),
    );
    const orphans = [...data.structures.keys(), ...data.units.keys()].filter(
      (id) => !rostered.has(id),
    );
    expect(orphans).toEqual(["sandwyrm"]);
  });

  it("uses lowercase kebab ids and no franchise terms", () => {
    const defs = [...data.structures.values(), ...data.units.values()];
    for (const def of defs) {
      expect(def.id).toMatch(DEF_ID_PATTERN);
      expect(findFranchiseTerms([def.id, def.name])).toEqual([]);
    }
  });

  it("keeps produces and producedBy in agreement", () => {
    for (const s of data.structures.values()) {
      for (const id of s.produces) expect(unit(id).producedBy).toContain(s.id);
    }
    for (const u of data.units.values()) {
      for (const id of u.producedBy) expect(structure(id).produces).toContain(u.id);
    }
  });

  it("leaves only the sandwyrm without a producer", () => {
    const unbuilt = [...data.units.values()].filter((u) => u.producedBy.length === 0);
    expect(unbuilt.map((u) => u.id)).toEqual(["sandwyrm"]);
    expect(unit("sandwyrm").class).toBe("worm");
  });

  it("restricts each house's unique buildings and units to that house", () => {
    expect(structure("meridian-slab-works").factionOnly).toBe("meridian");
    expect(structure("meridian-bastion-battery").factionOnly).toBe("meridian");
    expect(structure("tessarine-caravan-post").factionOnly).toBe("tessarine");
    expect(structure("tessarine-dust-sail").factionOnly).toBe("tessarine");
    expect(unit("meridian-bulwark-tank").producedBy).toEqual(["meridian-slab-works"]);
    expect(unit("tessarine-ridge-skiff").producedBy).toEqual(["tessarine-caravan-post"]);
  });

  it("gives the shared roles their functions", () => {
    const functions = Object.fromEntries(
      SHARED_STRUCTURES.map((id) => [id, structure(id).function]),
    );
    expect(functions).toEqual({
      yard: "yard",
      power: "power",
      refinery: "refinery",
      barracks: "barracks",
      factory: "factory",
      emplacement: "turret",
    });
  });

  it("makes the harvester and lifter carry loads and combat units carry weapons", () => {
    expect(unit("harvester").class).toBe("harvester");
    expect(unit("harvester").harvest).toBeDefined();
    expect(unit("lifter").class).toBe("air");
    expect(unit("lifter").lift).toBeDefined();
    for (const u of data.units.values()) {
      expect(u.weapon !== undefined, u.id).toBe(!WEAPONLESS_CLASSES.includes(u.class));
    }
    expect(structure("emplacement").weapon).toBeDefined();
    expect(structure("meridian-bastion-battery").weapon).toBeDefined();
  });

  it("roots the tech tree at the yard with no prerequisite cycles", () => {
    const depth = (id: string, seen: readonly string[] = []): number => {
      expect(seen).not.toContain(id);
      const requires = structure(id).requires;
      return requires.length === 0
        ? 0
        : 1 + Math.max(...requires.map((r) => depth(r, [...seen, id])));
    };
    expect(structure("yard").requires).toEqual([]);
    for (const id of data.structures.keys()) expect(depth(id)).toBeLessThanOrEqual(4);
    expect(structure("factory").requires).toContain("refinery");
  });

  it.each([
    ["meridian", "meridian-slab-works"],
    ["tessarine", "tessarine-caravan-post"],
  ])("lets the %s enemy build order be placed in sequence from a standing yard", (house, last) => {
    const built = new Set(["yard"]);
    for (const id of enemyBuildOrder(level01(), house)) {
      for (const need of structure(id).requires) expect(built).toContain(need);
      built.add(id);
    }
    expect(built.has(last)).toBe(true);
  });

  it.each(HOUSES)("lets %s reach a harvester with a 15% margin", (house) => {
    const supplies = data.levels.get("level-01")?.startingSupplies ?? 0;
    const path = cheapestPathToUnit(data, house, "harvester");
    expect(path.structures).toEqual(["power", "refinery", "factory"]);
    expect(fitsWithMargin(path.total, supplies)).toBe(true);
    expect(lowestPowerAtConsumer(data, path.structures)).toBeGreaterThanOrEqual(0);
  });

  it.each(HOUSES)(
    "affords the %s enemy pre-income prefix from the level's startingSupplies with the harvester queued after the factory, and keeps it powered",
    (house) => {
      const order = enemyBuildOrder(level01(), house);
      const prefix = order.slice(0, order.indexOf("emplacement") + 1);
      expect(prefix).toContain("factory");
      const spending = totalCost(data, prefix) + unit("harvester").cost;
      expect(spending).toBeLessThanOrEqual(level01().startingSupplies);
      expect(lowestPowerAtConsumer(data, prefix)).toBeGreaterThanOrEqual(0);
    },
  );

  it("lets every weapon hit ground or structures and some hit air", () => {
    const weapons = [...data.units.values(), ...data.structures.values()].flatMap((d) =>
      d.weapon ? [{ id: d.id, targets: d.weapon.targets }] : [],
    );
    for (const w of weapons) expect(w.targets.some((x) => x !== "air")).toBe(true);
    expect(weapons.filter((w) => w.targets.includes("air")).map((w) => w.id)).toEqual([
      "emplacement",
      "meridian-bastion-battery",
    ]);
  });

  it("lets every armed unit damage buildings", () => {
    const combat = [...data.units.values()].filter((u) => u.weapon);
    for (const u of combat) expect(u.weapon?.targets, u.id).toContain("structure");
  });

  it("leaves the sandwyrm weaponless, immobile to the movement system, with its own behavior", () => {
    const sandwyrm = unit("sandwyrm");
    expect(sandwyrm.weapon).toBeUndefined();
    expect(sandwyrm.speed).toBe(0);
    expect(sandwyrm.wyrm).toEqual({
      roamSpeed: 400,
      huntSpeed: 900,
      huntRange: 20000,
      devourRange: 1500,
      roamRadius: 8000,
    });
  });

  it("gives behavior to worms only", () => {
    for (const u of data.units.values())
      expect(u.wyrm !== undefined, u.id).toBe(u.class === "worm");
  });

  it("keeps the level wyrm params for the warning range only", () => {
    const params = data.levels.get("level-01")?.wyrms.params;
    expect(Object.keys(params ?? {})).toEqual(["warningRange"]);
  });

  it("separates the houses by their unique units", () => {
    const meridianTank = unit("meridian-bulwark-tank");
    const skiff = unit("tessarine-ridge-skiff");
    expect(meridianTank.hp).toBeGreaterThan(skiff.hp);
    expect(skiff.speed).toBeGreaterThan(meridianTank.speed);
    expect(skiff.cost).toBeLessThan(meridianTank.cost);
    expect(structure("tessarine-dust-sail").power).toBeGreaterThan(structure("power").power);
  });

  it("orders unit roles sensibly", () => {
    expect(unit("scout-buggy").speed).toBeGreaterThan(unit("medium-tank").speed);
    expect(unit("medium-tank").hp).toBeGreaterThan(unit("infantry").hp);
    expect(unit("artillery").weapon?.range).toBeGreaterThan(unit("medium-tank").weapon?.range ?? 0);
    expect(sorted(unit("artillery").weapon?.targets ?? [])).toEqual(["ground", "structure"]);
    expect(unit("sandwyrm").hp).toBeGreaterThan(unit("medium-tank").hp);
  });

  it("fills a harvester in under a minute and builds in sane time", () => {
    const harvest = unit("harvester").harvest;
    expect(harvest).toBeDefined();
    const fillTicks = (harvest?.capacity ?? 0) / (harvest?.rate ?? 1);
    expect(fillTicks).toBeLessThanOrEqual(60 * TICKS_PER_SECOND);
    for (const s of data.structures.values()) expect(s.buildTime).toBeGreaterThan(0);
  });

  it("keeps power producers positive and consumers negative", () => {
    for (const s of data.structures.values()) {
      if (s.function === "power") expect(s.power).toBeGreaterThan(0);
      else if (s.function !== "yard") expect(s.power).toBeLessThan(0);
    }
  });
});
