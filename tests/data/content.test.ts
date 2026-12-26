import { describe, expect, it } from "vitest";
import { loadGameData, type GameData } from "../../src/data/loader";
import type { StructureDef, UnitDef } from "../../src/data/schema";
import { findFranchiseTerms } from "./franchiseTerms";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";

const DEF_ID = /^[a-z][a-z0-9-]{0,63}$/;
const TICKS_PER_SECOND = 20;

const data: GameData = loadGameData({
  factions,
  structures,
  units,
  levels: [levels],
  story,
});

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
  it("defines the eight structures and eleven units the houses use", () => {
    expect(sorted(data.structures.keys())).toEqual(
      sorted([
        "yard",
        "power",
        "refinery",
        "barracks",
        "factory",
        "turret",
        "meridian-slab-works",
        "meridian-bastion-battery",
        "tessarine-caravan-post",
        "tessarine-windcatcher",
      ]),
    );
    expect(sorted(data.units.keys())).toEqual(
      sorted([
        "infantry",
        "scout-buggy",
        "medium-tank",
        "artillery",
        "harvester",
        "lifter",
        "sandwyrm",
        "meridian-rampart-guard",
        "meridian-bulwark-tank",
        "tessarine-ridge-skiff",
        "tessarine-gale-marksman",
      ]),
    );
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

  it("uses ids the sim accepts and no franchise terms", () => {
    const defs = [...data.structures.values(), ...data.units.values()];
    for (const def of defs) {
      expect(def.id).toMatch(DEF_ID);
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
    expect(structure("tessarine-windcatcher").factionOnly).toBe("tessarine");
    expect(unit("meridian-bulwark-tank").producedBy).toEqual(["meridian-slab-works"]);
    expect(unit("tessarine-ridge-skiff").producedBy).toEqual(["tessarine-caravan-post"]);
  });

  it("gives the shared roles their functions", () => {
    const functions = Object.fromEntries(
      ["yard", "power", "refinery", "barracks", "factory", "turret"].map((id) => [
        id,
        structure(id).function,
      ]),
    );
    expect(functions).toEqual({
      yard: "yard",
      power: "power",
      refinery: "refinery",
      barracks: "barracks",
      factory: "factory",
      turret: "turret",
    });
  });

  it("makes the harvester and lifter carry loads and combat units carry weapons", () => {
    expect(unit("harvester").class).toBe("harvester");
    expect(unit("harvester").harvest).toBeDefined();
    expect(unit("lifter").class).toBe("air");
    expect(unit("lifter").lift).toBeDefined();
    for (const id of ["infantry", "scout-buggy", "medium-tank", "artillery", "sandwyrm"]) {
      expect(unit(id).weapon).toBeDefined();
    }
    expect(structure("turret").weapon).toBeDefined();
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

  it("lets the enemy build order be placed in sequence from a standing yard", () => {
    const built = new Set(["yard"]);
    for (const id of data.levels.get("level-01")?.enemy.buildOrder ?? []) {
      for (const need of structure(id).requires) expect(built).toContain(need);
      built.add(id);
    }
    expect(built.has("tessarine-caravan-post")).toBe(true);
  });

  it("makes the starting economy affordable", () => {
    const supplies = data.levels.get("level-01")?.startingSupplies ?? 0;
    expect(structure("power").cost + structure("refinery").cost).toBeLessThanOrEqual(supplies);
  });

  it("separates the houses by their unique units", () => {
    const meridianTank = unit("meridian-bulwark-tank");
    const skiff = unit("tessarine-ridge-skiff");
    expect(meridianTank.hp).toBeGreaterThan(skiff.hp);
    expect(skiff.speed).toBeGreaterThan(meridianTank.speed);
    expect(skiff.cost).toBeLessThan(meridianTank.cost);
    expect(structure("tessarine-windcatcher").power).toBeGreaterThan(structure("power").power);
  });

  it("orders unit roles sensibly", () => {
    expect(unit("scout-buggy").speed).toBeGreaterThan(unit("medium-tank").speed);
    expect(unit("medium-tank").hp).toBeGreaterThan(unit("infantry").hp);
    expect(unit("artillery").weapon?.range).toBeGreaterThan(unit("medium-tank").weapon?.range ?? 0);
    expect(unit("artillery").weapon?.targets).toBe("structure");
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
